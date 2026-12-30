export type ObraStatus = 'Em Andamento' | 'Planejamento' | 'Concluída' | 'Pausada';

export type LancamentoType = 'custo_realizado' | 'custo_previsto' | 'receita';

export type LancamentoPaymentStatus = 'Pago' | 'Pendente' | 'Previsto' | 'Reservado';

export interface EncargoReserve {
  vacationCents: number;
  bonusCents: number;
  vacationReleasedOn?: string;
  vacationReference?: string;
  bonusReleasedOn?: string;
  bonusReference?: string;
  source?: string;
}

export const CORE_COST_PILLARS = [
  'Equipamentos',
  'Ferramentas',
  'Estruturas Metálicas',
  'Salários',
  'Encargos',
] as const;

export const LABOR_COST_CATEGORIES = ['Mão de Obra Direta', 'Mão de Obra Indireta'] as const;

const budgetLaborOrder: readonly string[] = [...LABOR_COST_CATEGORIES, 'Mão de Obra Direta e Indireta'];
const budgetCollator = new Intl.Collator('pt-BR', { numeric: true, sensitivity: 'base' });

export function compareBudgetNatures(a: string, b: string): number {
  const rank = (name: string) => {
    const exact = budgetLaborOrder.indexOf(name.trim());
    if (exact >= 0) return exact;
    return /^m[ãa]o de obra\b/i.test(name.trim()) ? 3 : 4;
  };
  return rank(a) - rank(b) || budgetCollator.compare(a, b);
}


export const COST_CATEGORY_GROUPS = [
  {
    label: 'Mão de Obra & Encargos',
    items: [
      ...LABOR_COST_CATEGORIES,
      'Mão de Obra Direta e Indireta',
      'Salários',
      'Encargos',
      'Benefícios e Alimentação',
      'Horas Extras e Adicionais',
      'EPIs e Segurança do Trabalho',
      'Serviços / Terceiros',
    ],
  },
  {
    label: 'Equipamentos, Máquinas & Logística',
    items: [
      'Equipamentos',
      'Ferramentas',
      'Locação de Máquinas e Andaimes',
      'Fretes, Transportes e Mobilização',
      'Combustíveis e Lubrificantes',
      'Manutenção e Peças',
    ],
  },
  {
    label: 'Materiais & Insumos de Obra',
    items: [
      'Estruturas Metálicas',
      'Materiais de Construção',
      'Concreto, Aço e Formas',
      'Cimento, Agregados e Argamassas',
      'Madeiras e Esquadrias',
      'Materiais Elétricos e Automação',
      'Materiais Hidráulicos e Saneamento',
      'Impermeabilização e Isolamento',
      'Tintas, Revestimentos e Acabamentos',
      'Consumíveis de Obra',
    ],
  },
  {
    label: 'Etapas & Disciplinas Construtivas',
    items: [
      'Infraestrutura',
      'Estrutura',
      'Vedações',
      'Instalações',
      'Acabamento',
      'Pavimentação',
      'Cobertura e Telhados',
      'Paisagismo e Urbanização',
    ],
  },
  {
    label: 'Engenharia, Indiretos & Tributos',
    items: [
      'Projetos, Laudos e Consultorias',
      'Ensaios Tecnológicos e Topografia',
      'Taxas, Licenças e ART/RRT',
      'Seguros e Garantias',
      'Despesas com Canteiro de Obras',
      'Hospedagem, Viagens e Deslocamentos',
      'Despesas Administrativas',
      'Impostos e Tributos',
      'DARF — Impostos de nota fiscal',
      'BDI',
      'Indiretos',
      'Geral',
    ],
  },
] as const;

const ALL_GROUPED_CATEGORIES = COST_CATEGORY_GROUPS.flatMap((g) => [...g.items]);

export const EXTRA_COST_CATEGORIES = ALL_GROUPED_CATEGORIES.filter(
  (cat) => !(CORE_COST_PILLARS as readonly string[]).includes(cat)
);

export const COST_CATEGORIES = [
  ...CORE_COST_PILLARS,
  ...EXTRA_COST_CATEGORIES,
] as const;

export type CostCategory = (typeof COST_CATEGORIES)[number];

export function collectCustomCostCategories(obras: Obra[]): string[] {
  const known = new Set<string>(COST_CATEGORIES as readonly string[]);
  const custom = new Set<string>();
  for (const obra of obras) {
    for (const cc of obra.costCenters) {
      const cat = cc.category?.trim();
      if (cat && !known.has(cat)) {
        custom.add(cat);
      }
    }
    for (const l of obra.lancamentos) {
      if (l.type === 'receita') continue;
      const cat = l.costCategory?.trim();
      if (cat && !known.has(cat)) {
        custom.add(cat);
      }
    }
  }
  return Array.from(custom).sort((a, b) => a.localeCompare(b, 'pt-BR'));
}

export function getCategoryGroupLabel(
  category: string,
  customCategories: string[] = []
): string {
  const normalized = category.trim();
  for (const group of COST_CATEGORY_GROUPS) {
    if ((group.items as readonly string[]).includes(normalized)) {
      return group.label;
    }
  }
  if (customCategories.includes(normalized)) {
    return 'Naturezas Personalizadas';
  }
  return 'Naturezas Personalizadas';
}

export const ENTRY_UNITS = [
  'un',
  'kg',
  't',
  'm',
  'm²',
  'm³',
  'l',
  'sc',
  'cx',
  'pç',
  'h',
  'diária',
  'mês',
  'cj',
  'vb',
] as const;

export interface CentroCusto {
  id: string;
  code: string;
  name: string;
  category: string;
  plannedBudget: number;
  monthlyTargets?: Record<string, number>; // YYYY-MM -> target amount in BRL
}

export interface Lancamento {
  id: string;
  costCenterId: string | null; // null when type === 'receita'
  costCategory?: string; // e.g., Equipamentos, Ferramentas, Estruturas Metálicas, Salários, Encargos
  type: LancamentoType;
  date: string; // YYYY-MM-DD (data de origem)
  competenceDate?: string;
  dueDate?: string;
  settlementDate?: string;
  expectedNetAmount?: number;
  reserveBreakdown?: EncargoReserve;
  description: string;
  unit?: string;
  quantity?: number;
  unitPrice?: number;
  supplierOrClient: string;
  documentNumber: string;
  amount: number;
  receivedAmount?: number;
  /** Read-only net amount still due, when the fiscal record supplies one. */
  receivableAmount?: number;
  receivableDate?: string;
  status: LancamentoPaymentStatus;
}

export interface Obra {
  /** Read-only reporting projection; never persisted. */
  financialBasis?: 'cash';
  reportingYear?: string;
  reportingPendingReceipts?: Lancamento[];
  /** Read-only gross/receivable detail for the cash dashboard and reports. */
  reportingMeasurements?: Lancamento[];
  bank?: ReturnType<typeof import("../utils/advances").bankPosition>;
  review?: {estimated:number; unlinked:{document:string;date:string;amount:number}[]; reconciled:string[]};
  reportingCashReceipts?: Lancamento[];
  reportingPendingCosts?: Lancamento[];
  id: string;
  code: string;
  name: string;
  scope?: string;
  client: string;
  location: string;
  manager: string;
  status: ObraStatus;
  registrationYear?: number;
  startDate: string;
  endDate: string;
  contractValue: number;
  contractMode?: 'fixed' | 'variable';
  modality?: 'fixed' | 'hh' | 'unit' | 'mixed';
  costCenters: CentroCusto[];
  lancamentos: Lancamento[];
  /** Read-only approved budget per cost category. */
  approvedBudget?: Record<string, number>;
}

export type CentroCustoSituacao = 'no_orcamento' | 'atencao' | 'estourado';

export interface CentroCustoSummary {
  id: string;
  code: string;
  name: string;
  category: string;
  plannedBudget: number;
  orcamentoBase: number;
  previsto: number; // Meta total orçada (orcamentoBase + lancamentosPrevistos)
  lancamentosPrevistos: number; // Orçamento Previsto (Metas) via lançamentos
  realizado: number; // Custo Realizado (Gasto efetivo)
  totalProjetado: number;
  desvio: number; // previsto - realizado
  desvioProjetado: number;
  percentualExecutado: number;
  participacaoRealizado: number;
  situacao: CentroCustoSituacao;
  lancamentosCount: number;
  hasMonthlyTargets: boolean;
  monthlyTargetsTotal: number;
}

export interface CategoryCostSummary {
  category: string;
  isCorePillar: boolean;
  orcamentoBase: number;
  previsto: number; // orcamentoBase + lancamentosPrevistos
  lancamentosPrevistos: number;
  realizado: number;
  desvio: number; // previsto - realizado
  percentualExecutado: number;
  centrosCount: number;
}

export type ResultadoStatus = 'lucro' | 'prejuizo' | 'equilibrio';

export interface ObraSummary {
  obraId: string;
  orcamentoBase: number;
  totalPrevisto: number; // Meta total orçada (orcamentoBase + totalLancamentosPrevistos)
  totalLancamentosPrevistos: number;
  totalRealizado: number;
  totalComprometido: number;
  desvioOrcamentario: number;
  desvioProjetado: number;
  percentualOrcamentoConsumido: number;
  receitaContratada: number;
  receitaMedida: number;
  percentualMedido: number;
  resultadoPrevisto: number;
  resultadoRealizado: number;
  saldoCaixa: number;
  margemPrevistaPercent: number;
  margemRealizadaPercent: number;
  statusResultado: ResultadoStatus;
  centrosCusto: CentroCustoSummary[];
  centrosEstouradosCount: number;
}

export interface PortfolioSummary {
  totalObras: number;
  obrasEmLucro: number;
  obrasEmPrejuizo: number;
  obrasEmEquilibrio: number;
  receitaTotalContratada: number;
  receitaTotalMedida: number;
  orcamentoBaseTotal: number;
  custoTotalPrevisto: number; // Meta total orçada (orcamentoBaseTotal + lancamentosPrevistosTotal)
  lancamentosPrevistosTotal: number;
  custoTotalRealizado: number;
  custoTotalComprometido: number;
  desvioTotalOrcamentario: number;
  resultadoTotalRealizado: number;
  margemConsolidadaPercent: number;
  statusConsolidado: ResultadoStatus;
}

export interface CostTimelinePoint {
  monthKey: string; // YYYY-MM
  label: string; // e.g. Jan/26
  orcamentoBasePeriodo: number;
  previstoPeriodo: number; // orcamentoBasePeriodo + lancamentoPrevistoPeriodo
  lancamentoPrevistoPeriodo: number;
  realizadoPeriodo: number;
  orcamentoBaseAcumulado: number;
  previstoAcumulado: number; // orcamentoBaseAcumulado + lancamentoPrevistoAcumulado
  lancamentoPrevistoAcumulado: number;
  realizadoAcumulado: number;
  desvioAcumulado: number; // previstoAcumulado - realizadoAcumulado
  desvioPercent: number; // ((realizado - previsto) / previsto) * 100
}

export interface FinancialAdvancePoint {
  monthKey: string;
  label: string;
  previstoMensal: number;
  gastoRealMensal: number;
  desvioMensal: number;
  previstoAcumulado: number;
  gastoRealAcumulado: number;
  saldoAcumulado: number;
  avancoPrevistoPercent: number;
  avancoRealPercent: number;
  consumoContratoPercent: number;
  isMonthOverrun: boolean;
  isAccumulatedOverrun: boolean;
}

export interface MonthlyBillingPoint {
  monthKey: string; // YYYY-MM
  label: string; // e.g. Mai/26
  faturamentoMedido: number; // receita entries in this month (all)
  faturamentoPago: number; // receita entries with status === 'Pago'
  faturamentoPendente: number; // receita entries not Pago
  custoPrevisto: number;
  custoRealizado: number;
  saldoMes: number; // faturamentoMedido - custoRealizado
  faturamentoAcumulado: number;
  medicoesCount: number;
}

export type MonthlyTargetSource = 'meta_definida' | 'rateio_automatico';

export interface MonthlyCostCenterComparison {
  costCenterId: string;
  code: string;
  name: string;
  category: string;
  monthKey: string;
  metaBaseMensal: number;
  metasLancadasMensal: number;
  metaMensal: number; // metaBaseMensal + metasLancadasMensal
  realizadoMensal: number;
  desvioMensal: number; // metaMensal - realizadoMensal
  percentualMeta: number;
  situacao: CentroCustoSituacao;
  source: MonthlyTargetSource;
}

export interface ObraMonthComparisonSummary {
  monthKey: string;
  label: string;
  totalMetaMensal: number;
  totalRealizadoMensal: number;
  totalDesvioMensal: number;
  percentualMetaTotal: number;
  items: MonthlyCostCenterComparison[];
}

export interface CriticalCostCenterAlert {
  obraId: string;
  obraCode: string;
  obraName: string;
  costCenterId: string;
  ccCode: string;
  ccName: string;
  ccCategory: string;
  previsto: number;
  realizado: number;
  desvio: number;
  percentualExecutado: number;
  situacao: CentroCustoSituacao;
}

export type AuthProviderType = 'supabase' | 'local';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  provider: AuthProviderType;
}

export interface AuthRuntimeConfig {
  provider: AuthProviderType;
  supabaseUrl?: string;
  supabaseAnonKey?: string;
  hasLocalUsers?: boolean;
  missingEnv?: {
    url: boolean;
    key: boolean;
  };
}

export interface ExpenseReportFilter {
  obraId?: string; // 'todas' or specific obra.id
  monthFrom?: string; // YYYY-MM
  monthTo?: string; // YYYY-MM
  category?: string; // 'todas' or cost category
  entryType?: 'todos' | 'custo_realizado' | 'custo_previsto';
  status?: 'todos' | LancamentoPaymentStatus;
}

export interface ExpenseReportObraRow {
  variableContract?: boolean;
  obraId: string;
  obraCode: string;
  obraName: string;
  client: string;
  status: ObraStatus;
  ccCode: string;
  ccName: string;
  receitaContratada: number;
  receitaMedida: number;
  receitaRecebida: number;
  orcamentoBase: number;
  aditivosPrevistos: number;
  previstoTotal: number; // orcamentoBase + aditivosPrevistos
  realizadoTotal: number;
  pagoTotal: number;
  pendenteTotal: number;
  desvio: number;
  percentualExecutado: number;
  resultadoRealizado: number;
  margemRealizadaPercent: number;
  statusResultado: ResultadoStatus;
  situacao: CentroCustoSituacao;
  itensCount: number;
}

export interface ExpenseReportCategoryRow {
  category: string;
  isCorePillar: boolean;
  orcamentoBase: number;
  previsto: number; // orcamentoBase + lancamentosPrevistos
  lancamentosPrevistos: number;
  realizado: number;
  pago: number;
  pendente: number;
  desvio: number;
  participacaoRealizadoPercent: number;
  percentualExecutado: number;
  itensCount: number;
}

export interface ExpenseReportSupplierRow {
  supplier: string;
  realizadoTotal: number;
  previstoTotal: number;
  pagoTotal: number;
  pendenteTotal: number;
  itensCount: number;
  participacaoRealizadoPercent: number;
}

export interface ExpenseReportMonthRow {
  monthKey: string;
  label: string;
  orcamentoBasePeriodo: number;
  lancamentosPrevistosPeriodo: number;
  previstoPeriodo: number; // orcamentoBasePeriodo + lancamentosPrevistosPeriodo
  realizadoPeriodo: number;
  desvioPeriodo: number;
  receitaMedidaPeriodo: number;
  saldoCaixaPeriodo: number;
  previstoAcumulado: number;
  realizadoAcumulado: number;
  desvioAcumulado: number;
}

export interface ExpenseReportItemRow {
  id: string;
  obraId: string;
  obraCode: string;
  obraName: string;
  ccCode: string;
  ccName: string;
  category: string;
  type: 'custo_realizado' | 'custo_previsto';
  date: string;
  monthKey: string;
  description: string;
  unit?: string;
  quantity?: number;
  unitPrice?: number;
  supplierOrClient: string;
  documentNumber: string;
  status: LancamentoPaymentStatus;
  amount: number;
}

export interface ExpenseReportData {
  hasVariableContracts?: boolean;
  filter: ExpenseReportFilter;
  totalObras: number;
  receitaContratadaTotal: number;
  receitaMedidaTotal: number;
  receitaRecebidaTotal: number;
  receitaAReceberTotal: number;
  orcamentoBaseTotal: number;
  aditivosPrevistosTotal: number;
  previstoTotal: number; // orcamentoBaseTotal + aditivosPrevistosTotal
  realizadoTotal: number;
  comprometidoTotal: number;
  pagoTotal: number;
  pendenteTotal: number;
  desvioTotal: number;
  desvioProjetadoTotal: number;
  percentualExecutado: number;
  resultadoPrevistoTotal: number;
  resultadoRealizadoTotal: number;
  margemPrevistaPercent: number;
  margemRealizadaPercent: number;
  statusResultadoTotal: ResultadoStatus;
  saldoCaixaMedido: number;
  saldoCaixaReal: number;
  realizadosCount: number;
  previstosCount: number;
  byObra: ExpenseReportObraRow[];
  byCategory: ExpenseReportCategoryRow[];
  bySupplier: ExpenseReportSupplierRow[];
  byMonth: ExpenseReportMonthRow[];
  items: ExpenseReportItemRow[];
}


