import type { Lancamento, CentroCusto } from '../types/construction';

export type CostRisk = 'overrun' | 'unbudgeted' | 'watch' | 'within';
export type CostBudget = { category: string; previsto: number };

export type CostDetail = {
  id: string;
  date: string;
  description: string;
  counterpart: string;
  document: string;
  cents: number;
  provision: boolean;
};

export type CostDiagnostic = {
  category: string;
  budgetCents: number;
  spentCents: number;
  grossCents: number;
  reversalsCents: number;
  exposureCents: number;
  consumption: number | null;
  risk: CostRisk;
  entries: CostDetail[];
  counterparts: { name: string; cents: number; count: number }[];
  months: { month: string; cents: number }[];
};

const cents = (value: number) => Number.isFinite(value) ? Math.round(value * 100) : 0;
const text = (value: string | null | undefined, fallback: string) => value?.trim() || fallback;
const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR');

/** Read-only diagnostic over the exact reconciled reporting entries; never persists or revises budgets. */
export function diagnoseCosts(
  budgets: readonly CostBudget[],
  entries: readonly Lancamento[],
  centers: readonly CentroCusto[],
) {
  const categories = new Map<string, { budgetCents: number; entries: CostDetail[] }>();
  const centerCategories = new Map(centers.map(center => [center.id, center.category]));
  const bucket = (category: string) => {
    const existing = categories.get(category);
    if (existing) return existing;
    const value = { budgetCents: 0, entries: [] as CostDetail[] };
    categories.set(category, value);
    return value;
  };

  for (const budget of budgets) bucket(text(budget.category, 'Geral')).budgetCents += cents(budget.previsto);
  for (const entry of entries) {
    if (entry.type !== 'custo_realizado') continue;
    const category = text(entry.costCategory, text(centerCategories.get(entry.costCenterId ?? ''), 'Geral'));
    // The existing cash projection excludes taxes passed through to third parties.
    if (normalize(category) === 'imposto retido') continue;
    const value = cents(entry.amount);
    if (!value) continue;
    bucket(category).entries.push({
      id: entry.id,
      date: entry.date,
      description: text(entry.description, 'Sem descrição'),
      counterpart: text(entry.supplierOrClient, 'Não informado'),
      document: text(entry.documentNumber, '—'),
      cents: value,
      provision: entry.id.startsWith('provision-fpg:'),
    });
  }

  const rows: CostDiagnostic[] = [];
  for (const [category, group] of categories) {
    const grossCents = group.entries.reduce((sum, entry) => sum + Math.max(0, entry.cents), 0);
    const reversalsCents = group.entries.reduce((sum, entry) => sum + Math.min(0, entry.cents), 0);
    const spentCents = grossCents + reversalsCents;
    if (!group.budgetCents && !group.entries.length) continue;
    const consumption = group.budgetCents > 0 ? spentCents / group.budgetCents * 100 : null;
    const risk: CostRisk = spentCents > 0 && group.budgetCents <= 0 ? 'unbudgeted'
      : spentCents > group.budgetCents ? 'overrun'
        : consumption !== null && consumption >= 80 ? 'watch' : 'within';
    const exposureCents = risk === 'unbudgeted' ? spentCents
      : risk === 'overrun' ? spentCents - group.budgetCents : 0;
    const counterpartMap = new Map<string, { name: string; cents: number; count: number }>();
    const monthMap = new Map<string, number>();
    for (const entry of group.entries) {
      const key = normalize(entry.counterpart);
      const counterpart = counterpartMap.get(key) ?? { name: entry.counterpart, cents: 0, count: 0 };
      counterpart.cents += entry.cents;
      counterpart.count += 1;
      counterpartMap.set(key, counterpart);
      const month = /^\d{4}-\d{2}/.test(entry.date) ? entry.date.slice(0, 7) : 'Sem data';
      monthMap.set(month, (monthMap.get(month) ?? 0) + entry.cents);
    }
    rows.push({
      category, budgetCents: group.budgetCents, spentCents, grossCents, reversalsCents,
      exposureCents, consumption, risk,
      entries: [...group.entries].sort((a,b) => Math.abs(b.cents) - Math.abs(a.cents) || b.date.localeCompare(a.date)),
      counterparts: [...counterpartMap.values()].sort((a,b) => b.cents - a.cents || a.name.localeCompare(b.name, 'pt-BR')),
      months: [...monthMap.entries()].sort(([a],[b]) => a.localeCompare(b)).map(([month, value]) => ({ month, cents: value })),
    });
  }
  const priority = { overrun: 0, unbudgeted: 0, watch: 1, within: 2 };
  rows.sort((a,b) => priority[a.risk] - priority[b.risk] || b.exposureCents - a.exposureCents || b.spentCents - a.spentCents || a.category.localeCompare(b.category, 'pt-BR'));
  const sumFor = (risk: CostRisk) => rows.filter(row => row.risk === risk).reduce((sum,row) => sum + row.exposureCents, 0);
  return {
    rows,
    totalBudgetCents: rows.reduce((sum,row) => sum + row.budgetCents, 0),
    totalSpentCents: rows.reduce((sum,row) => sum + row.spentCents, 0),
    overrunCents: sumFor('overrun'),
    unbudgetedCents: sumFor('unbudgeted'),
    overrunCount: rows.filter(row => row.risk === 'overrun').length,
    unbudgetedCount: rows.filter(row => row.risk === 'unbudgeted').length,
    watchCount: rows.filter(row => row.risk === 'watch').length,
  };
}

export function suggestedInvestigation(category: string, risk: CostRisk): string {
  const key = normalize(category);
  if (risk === 'unbudgeted') return 'Validar vínculo com o orçamento, escopo e documentação. Manter o custo registrado sem criar verba artificial.';
  if (/equipamento|maquina/.test(key)) return 'Cruzar locações e horas de utilização; verificar ociosidade, prazo contratual, devoluções e preço negociado.';
  if (/ferrament|epc|epi/.test(key)) return 'Verificar consumo, estoque, reposições frequentes, perdas e compras emergenciais.';
  if (/veiculo|combustivel|transporte/.test(key)) return 'Comparar quilometragem, utilização, consumo, manutenção, rotas e contratos.';
  if (/terceiro|servico/.test(key)) return 'Comparar medições, escopo executado, preço contratado e serviços adicionais.';
  if (/insumo|material|fabricacao/.test(key)) return 'Comparar quantidades consumidas, estoque, preços unitários, sobras e perdas.';
  if (/mao de obra/.test(key)) return 'Cruzar horas realizadas, equipe, avanço físico, folha e encargos; evitar confundir maior produção com ineficiência.';
  if (/imposto|darf|tributo/.test(key)) return 'Conferir competência, documentação e previsão tributária, respeitando as validações já efetuadas.';
  if (/alimentacao|hospedagem/.test(key)) return 'Comparar número de pessoas, diárias, utilização, condições comerciais e períodos.';
  return 'Conferir lançamentos de maior valor, frequência, preço, quantidade e justificativas em relação ao escopo.';
}
