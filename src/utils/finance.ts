import {isTaxProvisionEntry} from './cashProjection';
import {
  CORE_COST_PILLARS,
  type CategoryCostSummary,
  type CentroCusto,
  type CentroCustoSituacao,
  type CentroCustoSummary,
  type CostTimelinePoint,
  type CriticalCostCenterAlert,
  type ExpenseReportCategoryRow,
  type ExpenseReportData,
  type ExpenseReportFilter,
  type ExpenseReportItemRow,
  type ExpenseReportMonthRow,
  type ExpenseReportObraRow,
  type ExpenseReportSupplierRow,
  type FinancialAdvancePoint,
  type Lancamento,
  type MonthlyBillingPoint,
  type MonthlyCostCenterComparison,
  type Obra,
  type ObraMonthComparisonSummary,
  type ObraSummary,
  type PortfolioSummary,
  type ResultadoStatus,
} from '../types/construction';

export function formatCurrency(value: number): string {
  const normalized = Object.is(value, -0) ? 0 : value;
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(normalized);
}

export function formatSignedCurrency(value: number): string {
  const normalized = Object.is(value, -0) ? 0 : value;
  if (normalized > 0) {
    return `+${formatCurrency(normalized)}`;
  }
  return formatCurrency(normalized);
}

export function formatCompactCurrency(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 1_000_000) {
    return `${sign}R$ ${(abs / 1_000_000).toLocaleString('pt-BR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })} mi`;
  }
  if (abs >= 1_000) {
    return `${sign}R$ ${(abs / 1_000).toLocaleString('pt-BR', {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    })} mil`;
  }
  return formatCurrency(value);
}

export function formatQuantity(value: number): string {
  const normalized = Object.is(value, -0) ? 0 : value;
  return normalized.toLocaleString('pt-BR', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 4,
  });
}

export function formatPercent(value: number): string {
  const normalized = Object.is(value, -0) ? 0 : value;
  return `${normalized.toLocaleString('pt-BR', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })}%`;
}

export function formatDateBR(isoDate: string): string {
  if (!isoDate) return '—';
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function getResultadoStatus(valor: number): ResultadoStatus {
  if (valor > 0.005) return 'lucro';
  if (valor < -0.005) return 'prejuizo';
  return 'equilibrio';
}

export function computeCentroCustoSummary(
  cc: CentroCusto,
  lancamentos: Lancamento[],
  totalRealizadoObra: number
): CentroCustoSummary {
  const ccLancamentos = lancamentos.filter((l) => l.costCenterId === cc.id);

  const orcamentoBase = 0;
  const lancamentosPrevistos = ccLancamentos
    .filter((l) => l.type === 'custo_previsto')
    .reduce((acc, l) => acc + l.amount, 0);

  // Custo Previsto = soma exclusivamente dos lançamentos de custo_previsto (nunca soma no contrato nem usa base legada)
  const previsto = Math.round(lancamentosPrevistos * 100) / 100;

  // Custo Realizado = somente gastos efetivos (custo_realizado)
  const realizado = ccLancamentos
    .filter((l) => l.type === 'custo_realizado' && !isTaxProvisionEntry(l))
    .reduce((acc, l) => acc + l.amount, 0);

  const totalProjetado = realizado;
  const desvio = Math.round((previsto - realizado) * 100) / 100;
  const desvioProjetado = desvio;
  const percentualExecutado =
    previsto > 0 ? (realizado / previsto) * 100 : realizado > 0 ? 100 : 0;

  const participacaoRealizado =
    totalRealizadoObra > 0 ? (realizado / totalRealizadoObra) * 100 : 0;

  let situacao: CentroCustoSituacao = 'no_orcamento';
  if (realizado > previsto + 0.005) {
    situacao = 'estourado';
  } else if (previsto > 0 && realizado / previsto >= 0.9) {
    situacao = 'atencao';
  }

  return {
    id: cc.id,
    code: cc.code,
    name: cc.name,
    category: cc.category,
    plannedBudget: 0,
    orcamentoBase,
    previsto,
    lancamentosPrevistos,
    realizado,
    totalProjetado,
    desvio,
    desvioProjetado,
    percentualExecutado,
    participacaoRealizado,
    situacao,
    lancamentosCount: ccLancamentos.length,
    hasMonthlyTargets: false,
    monthlyTargetsTotal: 0,
  };
}

/** Analytical copy only: the ledger and persisted original amounts remain unchanged. */
export function withApprovedBudget(obra: Obra): Obra {
  if (!obra.approvedBudget || !Object.keys(obra.approvedBudget).length) return obra;
  const entries = [...obra.lancamentos];
  const categoryOf = (l: Lancamento) => l.costCategory?.trim() || obra.costCenters.find(c => c.id === l.costCenterId)?.category?.trim() || 'Geral';
  for (const [category, amount] of Object.entries(obra.approvedBudget)) {
    if (!Number.isFinite(amount) || amount < 0) continue;
    const matching = entries.filter(l => l.type === 'custo_previsto' && categoryOf(l) === category);
    const original = matching.reduce((a,l) => a+l.amount, 0);
    const delta = Math.round((amount-original)*100)/100;
    const center = matching[0]?.costCenterId || obra.costCenters.find(c => c.category === category)?.id || obra.costCenters[0]?.id;
    if (!center || !delta) continue;
    entries.push({id: 'approved-budget-'+category, costCenterId: center, costCategory: category, type: 'custo_previsto', date: obra.endDate, description: 'Ajuste orçamentário aprovado', supplierOrClient: '', documentNumber: '', amount: delta, status: matching[0]?.status || ('pendente' as Lancamento['status'])});
  }
  return {...obra, approvedBudget: undefined, lancamentos: entries};
}

export function computeObraSummary(obra: Obra): ObraSummary {
  obra = withApprovedBudget(obra);
  const totalRealizadoGeral = obra.lancamentos
    .filter((l) => l.type === 'custo_realizado' && !isTaxProvisionEntry(l))
    .reduce((acc, l) => acc + l.amount, 0);

  let centrosCusto = obra.costCenters.map((cc) =>
    computeCentroCustoSummary(cc, obra.lancamentos, totalRealizadoGeral)
  );

  const orcamentoBase = centrosCusto.reduce((acc, cc) => acc + cc.orcamentoBase, 0);
  const totalLancamentosPrevistos = centrosCusto.reduce(
    (acc, cc) => acc + cc.lancamentosPrevistos,
    0
  );
  const totalPrevisto = Math.round((orcamentoBase + totalLancamentosPrevistos) * 100) / 100;
  // A settled expense remains cash even without an assigned budget or center.
  const totalRealizado = obra.financialBasis==='cash'
    ? obra.lancamentos.filter(l=>l.type==='custo_realizado' && !isTaxProvisionEntry(l)).reduce((a,l)=>a+Math.round(l.amount*100),0)/100
    : centrosCusto.reduce((acc, cc) => acc + cc.realizado, 0);
  const totalComprometido = totalRealizado;
  const variableContract = obra.contractMode === 'variable';
  const hasBudget = totalPrevisto > 0;
  if (!hasBudget && (variableContract || obra.reportingYear)) {
    centrosCusto = centrosCusto.map(cc => ({ ...cc, desvio: 0, desvioProjetado: 0, percentualExecutado: 0, situacao: 'no_orcamento' }));
  }
  const desvioOrcamentario = hasBudget ? Math.round((totalPrevisto - totalRealizado) * 100) / 100 : 0;
  const desvioProjetado = desvioOrcamentario;
  const percentualOrcamentoConsumido = hasBudget ? (totalRealizado / totalPrevisto) * 100 : 0;

  const receitaContratada = variableContract ? 0 : obra.contractValue;
  const receitaMedida = obra.lancamentos
    .filter((l) => l.type === 'receita')
    .reduce((acc, l) => acc + l.amount, 0);

  const percentualMedido =
    receitaContratada > 0 ? (receitaMedida / receitaContratada) * 100 : 0;

  const resultadoPrevisto = variableContract ? 0 : receitaContratada - totalPrevisto;
  const resultadoBase = obra.financialBasis === 'cash' || variableContract || obra.reportingYear ? receitaMedida : receitaContratada;
  const resultadoRealizado = Math.round((resultadoBase - totalRealizado) * 100) / 100;
  const saldoCaixa = receitaMedida - totalRealizado;

  const margemPrevistaPercent =
    receitaContratada > 0 ? (resultadoPrevisto / receitaContratada) * 100 : 0;

  const margemRealizadaPercent =
    resultadoBase > 0
      ? (resultadoRealizado / resultadoBase) * 100
      : resultadoRealizado < 0
      ? -100
      : 0;

  const statusResultado = getResultadoStatus(resultadoRealizado);
  const centrosEstouradosCount = centrosCusto.filter(
    (cc) => cc.situacao === 'estourado'
  ).length;

  return {
    obraId: obra.id,
    orcamentoBase,
    totalPrevisto,
    totalLancamentosPrevistos,
    totalRealizado,
    totalComprometido,
    desvioOrcamentario,
    desvioProjetado,
    percentualOrcamentoConsumido,
    receitaContratada,
    receitaMedida,
    percentualMedido,
    resultadoPrevisto,
    resultadoRealizado,
    saldoCaixa,
    margemPrevistaPercent,
    margemRealizadaPercent,
    statusResultado,
    centrosCusto,
    centrosEstouradosCount,
  };
}

export function computePortfolioSummary(obras: Obra[]): PortfolioSummary {
  const summaries = obras.map(computeObraSummary);

  const receitaTotalContratada = summaries.reduce(
    (acc, s) => acc + s.receitaContratada,
    0
  );
  const receitaTotalMedida = summaries.reduce(
    (acc, s) => acc + s.receitaMedida,
    0
  );
  const orcamentoBaseTotal = summaries.reduce(
    (acc, s) => acc + s.orcamentoBase,
    0
  );
  const lancamentosPrevistosTotal = summaries.reduce(
    (acc, s) => acc + s.totalLancamentosPrevistos,
    0
  );
  const custoTotalPrevisto = Math.round((orcamentoBaseTotal + lancamentosPrevistosTotal) * 100) / 100;
  const custoTotalRealizado = summaries.reduce(
    (acc, s) => acc + s.totalRealizado,
    0
  );
  const custoTotalComprometido = custoTotalRealizado;
  const desvioTotalOrcamentario = Math.round(summaries.filter(s => s.totalPrevisto > 0).reduce((sum, s) => sum + s.desvioOrcamentario, 0) * 100) / 100;
  const resultadoTotalRealizado = Math.round(summaries.reduce((acc, s) => acc + s.resultadoRealizado, 0) * 100) / 100;
  const resultadoBaseConsolidado = summaries.reduce((acc, s, i) => acc + (obras[i].financialBasis === 'cash' || obras[i].contractMode === 'variable' ? s.receitaMedida : s.receitaContratada), 0);

  const margemConsolidadaPercent =
    resultadoBaseConsolidado > 0
      ? (resultadoTotalRealizado / resultadoBaseConsolidado) * 100
      : 0;

  return {
    totalObras: obras.length,
    obrasEmLucro: summaries.filter((s) => s.statusResultado === 'lucro').length,
    obrasEmPrejuizo: summaries.filter((s) => s.statusResultado === 'prejuizo')
      .length,
    obrasEmEquilibrio: summaries.filter(
      (s) => s.statusResultado === 'equilibrio'
    ).length,
    receitaTotalContratada,
    receitaTotalMedida,
    orcamentoBaseTotal,
    custoTotalPrevisto,
    lancamentosPrevistosTotal,
    custoTotalRealizado,
    custoTotalComprometido,
    desvioTotalOrcamentario,
    resultadoTotalRealizado,
    margemConsolidadaPercent,
    statusConsolidado: getResultadoStatus(resultadoTotalRealizado),
  };
}

function escapeCsvCell(value: string | number): string {
  const str = String(value ?? '');
  if (str.includes(';') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportObraToCsv(obra: Obra): string {
  const summary = computeObraSummary(obra);
  const ccMap = new Map(obra.costCenters.map((cc) => [cc.id, `${cc.code} - ${cc.name}`]));

  const lines: string[] = [];
  lines.push(['Obra', obra.code, obra.name, 'Cliente', obra.client].map(escapeCsvCell).join(';'));
  lines.push(
    [
      'Contrato',
      obra.contractMode === 'variable' ? 'Por medição' : summary.receitaContratada.toFixed(2),
      'Previsto Total',
      summary.totalPrevisto.toFixed(2),
      'Realizado Total',
      summary.totalRealizado.toFixed(2),
      'Resultado',
      summary.resultadoRealizado.toFixed(2),
      'Situacao',
      summary.statusResultado.toUpperCase(),
    ]
      .map(escapeCsvCell)
      .join(';')
  );
  lines.push('');
  lines.push(
    ['Codigo CC', 'Centro de Custo', 'Categoria', 'Valor Previsto (R$)', 'Valor Gasto (R$)', 'Saldo (R$)', 'Executado (%)', 'Situacao']
      .map(escapeCsvCell)
      .join(';')
  );

  for (const cc of summary.centrosCusto) {
    lines.push(
      [
        cc.code,
        cc.name,
        cc.category,
        cc.previsto.toFixed(2),
        cc.realizado.toFixed(2),
        cc.desvio.toFixed(2),
        cc.percentualExecutado.toFixed(1),
        cc.situacao,
      ]
        .map(escapeCsvCell)
        .join(';')
    );
  }

  lines.push('');
  lines.push(
    [
      'Data',
      'Tipo',
      'Centro de Custo',
      'Discriminacao / Descricao',
      'Unidade',
      'Quantidade',
      'Valor Unitario (R$)',
      'Fornecedor/Cliente',
      'Documento',
      'Status',
      'Valor Total (R$)',
    ]
      .map(escapeCsvCell)
      .join(';')
  );

  for (const l of obra.lancamentos) {
    const tipoLabel =
      l.type === 'custo_realizado'
        ? 'Custo Realizado (Gasto)'
        : l.type === 'custo_previsto'
        ? 'Custo Previsto'
        : 'Receita';
    const computedUnitPrice =
      l.unitPrice !== undefined
        ? l.unitPrice
        : l.quantity && l.quantity > 0
        ? l.amount / l.quantity
        : undefined;
    lines.push(
      [
        l.date,
        tipoLabel,
        l.costCenterId ? ccMap.get(l.costCenterId) ?? '—' : 'Receita da Obra',
        l.description,
        l.unit ?? (l.type === 'receita' ? '—' : ''),
        l.quantity !== undefined ? String(l.quantity) : '',
        computedUnitPrice !== undefined ? computedUnitPrice.toFixed(2) : '',
        l.supplierOrClient,
        l.documentNumber,
        l.status,
        l.amount.toFixed(2),
      ]
        .map(escapeCsvCell)
        .join(';')
    );
  }

  return `\uFEFF${lines.join('\r\n')}`;
}

const MONTH_NAMES_PT = [
  'Jan',
  'Fev',
  'Mar',
  'Abr',
  'Mai',
  'Jun',
  'Jul',
  'Ago',
  'Set',
  'Out',
  'Nov',
  'Dez',
];

export interface NormalizedDateRange {
  from?: string;
  to?: string;
  wasSwapped: boolean;
  isActive: boolean;
}

export function normalizeDateRange(
  dateFrom?: string | null,
  dateTo?: string | null
): NormalizedDateRange {
  const cleanFrom = dateFrom?.trim() || undefined;
  const cleanTo = dateTo?.trim() || undefined;
  if (cleanFrom && cleanTo && cleanFrom > cleanTo) {
    return {
      from: cleanTo,
      to: cleanFrom,
      wasSwapped: true,
      isActive: true,
    };
  }
  return {
    from: cleanFrom,
    to: cleanTo,
    wasSwapped: false,
    isActive: Boolean(cleanFrom || cleanTo),
  };
}

export function isIsoDateInRange(
  isoDate: string | undefined | null,
  dateFrom?: string | null,
  dateTo?: string | null
): boolean {
  const { from, to, isActive } = normalizeDateRange(dateFrom, dateTo);
  if (!isActive) return true;
  if (!isoDate) return false;
  const normalized = isoDate.slice(0, 10);
  if (from && normalized < from) return false;
  if (to && normalized > to) return false;
  return true;
}

export function filterLancamentosByDateRange(
  lancamentos: Lancamento[],
  dateFrom?: string | null,
  dateTo?: string | null
): Lancamento[] {
  const { from, to, isActive } = normalizeDateRange(dateFrom, dateTo);
  if (!isActive) return lancamentos;
  return lancamentos.filter((l) => isIsoDateInRange(l.date, from, to));
}

export function buildDateFilteredObra(
  obra: Obra,
  dateFrom?: string | null,
  dateTo?: string | null
): Obra {
  const { from, to, isActive } = normalizeDateRange(dateFrom, dateTo);
  if (!isActive) return obra;

  const filteredLancamentos = filterLancamentosByDateRange(obra.lancamentos, from, to);

  let startDate = obra.startDate;
  let endDate = obra.endDate;

  if (from && to) {
    startDate = from;
    endDate = to;
  } else if (from) {
    startDate = from;
    if (!endDate || endDate < from) {
      let maxEntryDate = from;
      for (const l of filteredLancamentos) {
        const d = l.date?.slice(0, 10);
        if (d && d > maxEntryDate) maxEntryDate = d;
      }
      endDate = maxEntryDate;
    }
  } else if (to) {
    endDate = to;
    if (!startDate || startDate > to) {
      let minEntryDate = to;
      for (const l of filteredLancamentos) {
        const d = l.date?.slice(0, 10);
        if (d && d < minEntryDate) minEntryDate = d;
      }
      startDate = minEntryDate;
    }
  }

  return {
    ...obra,
    startDate,
    endDate,
    approvedBudget: undefined,
    lancamentos: filteredLancamentos,
    reportingCashReceipts:obra.reportingCashReceipts?.filter(e=>isIsoDateInRange(e.date,from,to)),
    ...(obra.reportingMeasurements?{reportingMeasurements:obra.reportingMeasurements.filter(e=>isIsoDateInRange(e.date,from,to))}:{}),
    ...(obra.reportingPendingReceipts?{reportingPendingReceipts:obra.reportingPendingReceipts.filter(e=>isIsoDateInRange(e.receivableDate||e.dueDate||e.date,from,to))}:{}),
    ...(obra.reportingPendingCosts?{reportingPendingCosts:obra.reportingPendingCosts.filter(e=>isIsoDateInRange(e.dueDate||e.date,from,to))}:{}),
  };
}

export function toMonthKey(isoDate: string): string | null {
  if (!isoDate || isoDate.length < 7) return null;
  const match = /^(\d{4})-(\d{2})/.exec(isoDate);
  if (!match) return null;
  return `${match[1]}-${match[2]}`;
}

export function formatMonthLabel(monthKey: string): string {
  const [yearStr, monthStr] = monthKey.split('-');
  const monthIdx = Number(monthStr) - 1;
  const monthName = MONTH_NAMES_PT[monthIdx] ?? monthStr;
  return `${monthName}/${yearStr.slice(2)}`;
}

export function enumerateMonthKeys(startKey: string, endKey: string): string[] {
  const [sy, sm] = startKey.split('-').map(Number);
  const [ey, em] = endKey.split('-').map(Number);
  if (!Number.isFinite(sy) || !Number.isFinite(sm) || !Number.isFinite(ey) || !Number.isFinite(em)) {
    return [startKey];
  }
  const keys: string[] = [];
  let y = sy;
  let m = sm;
  let guard = 0;
  while ((y < ey || (y === ey && m <= em)) && guard < 120) {
    keys.push(`${y}-${String(m).padStart(2, '0')}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
    guard += 1;
  }
  return keys.length > 0 ? keys : [startKey];
}

function getPlannedMonthRange(obra: Obra): {
  plannedStart: string;
  plannedEnd: string;
  plannedMonths: string[];
} {
  if(obra.reportingYear) {const y=obra.reportingYear;return {plannedStart:y+'-01',plannedEnd:y+'-12',plannedMonths:enumerateMonthKeys(y+'-01',y+'-12')};}
  const fallbackMonth = new Date().toISOString().slice(0, 7);
  const rawStart = toMonthKey(obra.startDate) ?? fallbackMonth;
  const rawEnd = toMonthKey(obra.endDate) ?? rawStart;
  const plannedStart = rawStart <= rawEnd ? rawStart : rawEnd;
  const plannedEnd = rawStart <= rawEnd ? rawEnd : rawStart;
  return {
    plannedStart,
    plannedEnd,
    plannedMonths: enumerateMonthKeys(plannedStart, plannedEnd),
  };
}

export function getObraScheduleMonths(obra: Obra): Array<{ monthKey: string; label: string }> {
  const { plannedStart, plannedEnd } = getPlannedMonthRange(obra);
  let minMonth = plannedStart;
  let maxMonth = plannedEnd;

  for (const l of obra.lancamentos) {
    const mk = toMonthKey(l.date);
    if (mk) {
      if (mk < minMonth) minMonth = mk;
      if (mk > maxMonth) maxMonth = mk;
    }
  }

  return enumerateMonthKeys(minMonth, maxMonth).map((monthKey) => ({
    monthKey,
    label: formatMonthLabel(monthKey),
  }));
}

export function computeObraCostTimeline(
  obra: Obra,
  costCenterId?: string | null
): CostTimelinePoint[] {
  const { plannedStart, plannedEnd } = getPlannedMonthRange(obra);

  const costEntries = obra.lancamentos.filter((l) => {
    if (isTaxProvisionEntry(l) || (l.type !== 'custo_realizado' && l.type !== 'custo_previsto')) return false;
    if (costCenterId && l.costCenterId !== costCenterId) return false;
    return true;
  });

  let minMonth = plannedStart;
  let maxMonth = plannedEnd;

  for (const entry of costEntries) {
    const mk = toMonthKey(entry.date);
    if (mk) {
      if (mk < minMonth) minMonth = mk;
      if (mk > maxMonth) maxMonth = mk;
    }
  }

  const allMonths = enumerateMonthKeys(minMonth, maxMonth);

  const realizedByMonth = new Map<string, number>();
  const additivePlannedByMonth = new Map<string, number>();

  for (const entry of costEntries) {
    const mk = toMonthKey(entry.date) ?? plannedStart;
    if (entry.type === 'custo_realizado') {
      realizedByMonth.set(mk, (realizedByMonth.get(mk) ?? 0) + entry.amount);
    } else if (entry.type === 'custo_previsto') {
      additivePlannedByMonth.set(
        mk,
        (additivePlannedByMonth.get(mk) ?? 0) + entry.amount
      );
    }
  }

  let prevAcc = 0;
  let realAcc = 0;

  return allMonths.map((monthKey) => {
    const lancamentoPrevistoPeriodo = additivePlannedByMonth.get(monthKey) ?? 0;
    const previstoPeriodo = lancamentoPrevistoPeriodo;
    const realizadoPeriodo = realizedByMonth.get(monthKey) ?? 0;

    prevAcc += previstoPeriodo;
    realAcc += realizadoPeriodo;

    const desvioAcumulado = prevAcc - realAcc;
    const desvioPercent =
      prevAcc > 0 ? ((realAcc - prevAcc) / prevAcc) * 100 : realAcc > 0 ? 100 : 0;

    return {
      monthKey,
      label: formatMonthLabel(monthKey),
      orcamentoBasePeriodo: 0,
      previstoPeriodo: Math.round(previstoPeriodo * 100) / 100,
      lancamentoPrevistoPeriodo: Math.round(lancamentoPrevistoPeriodo * 100) / 100,
      realizadoPeriodo: Math.round(realizadoPeriodo * 100) / 100,
      orcamentoBaseAcumulado: 0,
      previstoAcumulado: Math.round(prevAcc * 100) / 100,
      lancamentoPrevistoAcumulado: Math.round(prevAcc * 100) / 100,
      realizadoAcumulado: Math.round(realAcc * 100) / 100,
      desvioAcumulado: Math.round(desvioAcumulado * 100) / 100,
      desvioPercent: Math.round(desvioPercent * 10) / 10,
    };
  });
}

export function computeFinancialAdvanceSeries(
  obra: Obra,
  costCenterId?: string | null
): FinancialAdvancePoint[] {
  const timeline = computeObraCostTimeline(obra, costCenterId);
  if (timeline.length === 0) return [];

  const totalPrevisto = timeline[timeline.length - 1].previstoAcumulado;
  const contractCeiling = obra.contractValue > 0 ? obra.contractValue : 0;

  return timeline.map((pt) => {
    const previstoMensal = pt.previstoPeriodo;
    const gastoRealMensal = pt.realizadoPeriodo;
    const desvioMensal = Math.round((previstoMensal - gastoRealMensal) * 100) / 100;
    const previstoAcumulado = pt.previstoAcumulado;
    const gastoRealAcumulado = pt.realizadoAcumulado;
    const saldoAcumulado = pt.desvioAcumulado;

    const avancoPrevistoPercent =
      totalPrevisto > 0
        ? Math.round((previstoAcumulado / totalPrevisto) * 1000) / 10
        : 0;
    const avancoRealPercent =
      totalPrevisto > 0
        ? Math.round((gastoRealAcumulado / totalPrevisto) * 1000) / 10
        : gastoRealAcumulado > 0
        ? 100
        : 0;
    const consumoContratoPercent =
      contractCeiling > 0
        ? Math.round((gastoRealAcumulado / contractCeiling) * 1000) / 10
        : 0;

    return {
      monthKey: pt.monthKey,
      label: pt.label,
      previstoMensal,
      gastoRealMensal,
      desvioMensal,
      previstoAcumulado,
      gastoRealAcumulado,
      saldoAcumulado,
      avancoPrevistoPercent,
      avancoRealPercent,
      consumoContratoPercent,
      isMonthOverrun: gastoRealMensal > previstoMensal + 0.005,
      isAccumulatedOverrun: gastoRealAcumulado > previstoAcumulado + 0.005,
    };
  });
}

export function computeObraMonthComparison(
  obra: Obra,
  monthKey: string
): ObraMonthComparisonSummary {
  const items: MonthlyCostCenterComparison[] = obra.costCenters.map((cc) => {
    const metaBaseMensal = 0;

    const metasLancadasMensal =
      Math.round(
        obra.lancamentos
          .filter(
            (l) =>
              l.costCenterId === cc.id &&
              l.type === 'custo_previsto' &&
              toMonthKey(l.date) === monthKey
          )
          .reduce((acc, l) => acc + l.amount, 0) * 100
      ) / 100;

    const metaMensal = metasLancadasMensal;

    const realizadoMensal =
      Math.round(
        obra.lancamentos
          .filter(
            (l) =>
              l.costCenterId === cc.id &&
              l.type === 'custo_realizado' && !isTaxProvisionEntry(l) &&
              toMonthKey(l.date) === monthKey
          )
          .reduce((acc, l) => acc + l.amount, 0) * 100
      ) / 100;

    const desvioMensal = Math.round((metaMensal - realizadoMensal) * 100) / 100;
    const percentualMeta =
      metaMensal > 0
        ? (realizadoMensal / metaMensal) * 100
        : realizadoMensal > 0
        ? 100
        : 0;

    let situacao: CentroCustoSituacao = 'no_orcamento';
    if (realizadoMensal > metaMensal + 0.005) {
      situacao = 'estourado';
    } else if (metaMensal > 0 && realizadoMensal / metaMensal >= 0.9) {
      situacao = 'atencao';
    }

    return {
      costCenterId: cc.id,
      code: cc.code,
      name: cc.name,
      category: cc.category,
      monthKey,
      metaBaseMensal,
      metasLancadasMensal,
      metaMensal,
      realizadoMensal,
      desvioMensal,
      percentualMeta: Math.round(percentualMeta * 10) / 10,
      situacao,
      source: 'rateio_automatico',
    };
  });

  const totalMetaMensal =
    Math.round(items.reduce((acc, i) => acc + i.metaMensal, 0) * 100) / 100;
  const totalRealizadoMensal =
    Math.round(items.reduce((acc, i) => acc + i.realizadoMensal, 0) * 100) / 100;
  const totalDesvioMensal =
    Math.round((totalMetaMensal - totalRealizadoMensal) * 100) / 100;
  const percentualMetaTotal =
    totalMetaMensal > 0
      ? Math.round((totalRealizadoMensal / totalMetaMensal) * 1000) / 10
      : totalRealizadoMensal > 0
      ? 100
      : 0;

  return {
    monthKey,
    label: formatMonthLabel(monthKey),
    totalMetaMensal,
    totalRealizadoMensal,
    totalDesvioMensal,
    percentualMetaTotal,
    items,
  };
}

export function pickDefaultComparisonMonth(obra: Obra): string {
  const months = getObraScheduleMonths(obra);
  const realizedMonths = obra.lancamentos
    .filter((l) => l.type === 'custo_realizado' && !isTaxProvisionEntry(l))
    .map((l) => toMonthKey(l.date))
    .filter((mk): mk is string => Boolean(mk))
    .sort();
  if (realizedMonths.length > 0) {
    return realizedMonths[realizedMonths.length - 1];
  }
  return months[0]?.monthKey ?? new Date().toISOString().slice(0, 7);
}

export function computePortfolioCostTimeline(obras: Obra[]): CostTimelinePoint[] {
  if (obras.length === 0) return [];

  const perObraTimelines = obras.map((obra) => computeObraCostTimeline(obra));
  const monthBuckets = new Map<
    string,
    { base: number; previsto: number; lancPrev: number; realizado: number }
  >();

  let minMonth = '';
  let maxMonth = '';

  for (const series of perObraTimelines) {
    for (const pt of series) {
      if (!minMonth || pt.monthKey < minMonth) minMonth = pt.monthKey;
      if (!maxMonth || pt.monthKey > maxMonth) maxMonth = pt.monthKey;
      const existing = monthBuckets.get(pt.monthKey) ?? {
        base: 0,
        previsto: 0,
        lancPrev: 0,
        realizado: 0,
      };
      existing.base += pt.orcamentoBasePeriodo;
      existing.previsto += pt.previstoPeriodo;
      existing.lancPrev += pt.lancamentoPrevistoPeriodo;
      existing.realizado += pt.realizadoPeriodo;
      monthBuckets.set(pt.monthKey, existing);
    }
  }

  if (!minMonth || !maxMonth) return [];

  const allMonths = enumerateMonthKeys(minMonth, maxMonth);
  let baseAcc = 0;
  let prevAcc = 0;
  let lancPrevAcc = 0;
  let realAcc = 0;

  return allMonths.map((monthKey) => {
    const bucket = monthBuckets.get(monthKey) ?? {
      base: 0,
      previsto: 0,
      lancPrev: 0,
      realizado: 0,
    };
    baseAcc += bucket.base;
    prevAcc += bucket.previsto;
    lancPrevAcc += bucket.lancPrev;
    realAcc += bucket.realizado;

    const desvioAcumulado = prevAcc - realAcc;
    const desvioPercent =
      prevAcc > 0 ? ((realAcc - prevAcc) / prevAcc) * 100 : realAcc > 0 ? 100 : 0;

    return {
      monthKey,
      label: formatMonthLabel(monthKey),
      orcamentoBasePeriodo: Math.round(bucket.base * 100) / 100,
      previstoPeriodo: Math.round(bucket.previsto * 100) / 100,
      lancamentoPrevistoPeriodo: Math.round(bucket.lancPrev * 100) / 100,
      realizadoPeriodo: Math.round(bucket.realizado * 100) / 100,
      orcamentoBaseAcumulado: Math.round(baseAcc * 100) / 100,
      previstoAcumulado: Math.round(prevAcc * 100) / 100,
      lancamentoPrevistoAcumulado: Math.round(lancPrevAcc * 100) / 100,
      realizadoAcumulado: Math.round(realAcc * 100) / 100,
      desvioAcumulado: Math.round(desvioAcumulado * 100) / 100,
      desvioPercent: Math.round(desvioPercent * 10) / 10,
    };
  });
}

export function getCriticalCostCenters(obras: Obra[]): CriticalCostCenterAlert[] {
  const alerts: CriticalCostCenterAlert[] = [];

  for (const obra of obras) {
    const summary = computeObraSummary(obra);
    if (summary.totalPrevisto <= 0) continue;
    for (const cc of summary.centrosCusto) {
      if (cc.situacao === 'estourado' || cc.situacao === 'atencao') {
        alerts.push({
          obraId: obra.id,
          obraCode: obra.code,
          obraName: obra.name,
          costCenterId: cc.id,
          ccCode: cc.code,
          ccName: cc.name,
          ccCategory: cc.category,
          previsto: cc.previsto,
          realizado: cc.realizado,
          desvio: cc.desvio,
          percentualExecutado: cc.percentualExecutado,
          situacao: cc.situacao,
        });
      }
    }
  }

  return alerts.sort((a, b) => {
    if (a.situacao !== b.situacao) {
      return a.situacao === 'estourado' ? -1 : 1;
    }
    return a.desvio - b.desvio;
  });
}

export function computeCategoryBreakdown(
  obras: Obra[],
  extraCategories: string[] = []
): CategoryCostSummary[] {
  const buckets = new Map<
    string,
    { previsto: number; lancamentosPrevistos: number; realizado: number; centrosCount: number }
  >();

  for (const pillar of CORE_COST_PILLARS) {
    buckets.set(pillar, {
      previsto: 0,
      lancamentosPrevistos: 0,
      realizado: 0,
      centrosCount: 0,
    });
  }

  const extraSet = new Set<string>();
  for (const rawExtra of extraCategories) {
    const cleaned = rawExtra.trim();
    if (cleaned && cleaned !== 'Geral') {
      extraSet.add(cleaned);
      if (!buckets.has(cleaned)) {
        buckets.set(cleaned, {
          previsto: 0,
          lancamentosPrevistos: 0,
          realizado: 0,
          centrosCount: 0,
        });
      }
    }
  }

  for (const rawObra of obras) {
    const obra = withApprovedBudget(rawObra);
    const ccCategoryMap = new Map<string, string>();
    for (const cc of obra.costCenters) {
      const cat = cc.category?.trim() || 'Geral';
      ccCategoryMap.set(cc.id, cat);
      const current = buckets.get(cat) ?? {
        previsto: 0,
        lancamentosPrevistos: 0,
        realizado: 0,
        centrosCount: 0,
      };
      current.centrosCount += 1;
      buckets.set(cat, current);
    }

    for (const l of obra.lancamentos) {
      if (l.type === 'receita') continue;
      const fallbackCat = l.costCenterId
        ? ccCategoryMap.get(l.costCenterId) ?? 'Geral'
        : 'Geral';
      const cat = l.costCategory?.trim() || fallbackCat;
      const current = buckets.get(cat) ?? {
        previsto: 0,
        lancamentosPrevistos: 0,
        realizado: 0,
        centrosCount: 0,
      };
      if (l.type === 'custo_previsto') {
        current.lancamentosPrevistos += l.amount;
      } else if (l.type === 'custo_realizado' && !isTaxProvisionEntry(l)) {
        current.realizado += l.amount;
      }
      buckets.set(cat, current);
    }
  }

  const coreSet = new Set<string>(CORE_COST_PILLARS);
  const results: CategoryCostSummary[] = [];

  for (const [category, stats] of buckets.entries()) {
    const isCorePillar = coreSet.has(category);
    const isConfiguredExtra = extraSet.has(category);
    if (
      !isCorePillar &&
      !isConfiguredExtra &&
      stats.previsto === 0 &&
      stats.lancamentosPrevistos === 0 &&
      stats.realizado === 0
    ) {
      continue;
    }
    if (
      category === 'Geral' &&
      stats.realizado === 0 &&
      stats.lancamentosPrevistos === 0
    ) {
      continue;
    }
    const orcamentoBase = Math.round(stats.previsto * 100) / 100;
    const lancamentosPrevistos = Math.round(stats.lancamentosPrevistos * 100) / 100;
    const previsto = Math.round((orcamentoBase + lancamentosPrevistos) * 100) / 100;
    const realizado = Math.round(stats.realizado * 100) / 100;
    const desvio = Math.round((previsto - realizado) * 100) / 100;
    const percentualExecutado =
      previsto > 0
        ? Math.round((realizado / previsto) * 1000) / 10
        : realizado > 0
        ? 100
        : 0;
    results.push({
      category,
      isCorePillar,
      orcamentoBase,
      previsto,
      lancamentosPrevistos,
      realizado,
      desvio,
      percentualExecutado,
      centrosCount: stats.centrosCount,
    });
  }

  return results.sort((a, b) => {
    if (a.isCorePillar !== b.isCorePillar) {
      return a.isCorePillar ? -1 : 1;
    }
    if (a.isCorePillar && b.isCorePillar) {
      return (
        CORE_COST_PILLARS.indexOf(a.category as (typeof CORE_COST_PILLARS)[number]) -
        CORE_COST_PILLARS.indexOf(b.category as (typeof CORE_COST_PILLARS)[number])
      );
    }
    if (b.realizado !== a.realizado) {
      return b.realizado - a.realizado;
    }
    if (b.previsto !== a.previsto) {
      return b.previsto - a.previsto;
    }
    return a.category.localeCompare(b.category, 'pt-BR');
  });
}

export function computeMonthlyBillingSeries(obras: Obra[]): MonthlyBillingPoint[] {
  if (obras.length === 0) return [];

  const costTimeline = computePortfolioCostTimeline(obras);
  const costByMonth = new Map<string, { previsto: number; realizado: number }>();
  let minMonth = '';
  let maxMonth = '';

  for (const pt of costTimeline) {
    costByMonth.set(pt.monthKey, {
      previsto: pt.previstoPeriodo,
      realizado: pt.realizadoPeriodo,
    });
    if (!minMonth || pt.monthKey < minMonth) minMonth = pt.monthKey;
    if (!maxMonth || pt.monthKey > maxMonth) maxMonth = pt.monthKey;
  }

  const revenueByMonth = new Map<
    string,
    { total: number; pago: number; pendente: number; count: number }
  >();

  for (const obra of obras) {
    for (const l of obra.lancamentos) {
      if (l.type !== 'receita') continue;
      const mk = toMonthKey(l.date);
      if (!mk) continue;
      if (!minMonth || mk < minMonth) minMonth = mk;
      if (!maxMonth || mk > maxMonth) maxMonth = mk;
      const bucket = revenueByMonth.get(mk) ?? {
        total: 0,
        pago: 0,
        pendente: 0,
        count: 0,
      };
      bucket.total += l.amount;
      const recebido = l.receivedAmount ?? (l.status === 'Pago' ? l.amount : 0);
      bucket.pago += recebido;
      if (!obra.reportingPendingReceipts && l.status !== 'Pago') bucket.pendente += l.receivableAmount ?? Math.max(0, l.amount - recebido);
      bucket.count += 1;
      revenueByMonth.set(mk, bucket);
    }
    // Open invoices are shown by due date, but never included as cash received.
    for (const entry of obra.reportingPendingReceipts ?? obra.reportingMeasurements ?? []) {
      if (entry.status === 'Pago') continue;
      const pending = entry.receivableAmount ?? Math.max(0, entry.amount - (entry.receivedAmount ?? 0));
      const mk = toMonthKey(entry.receivableDate || entry.date);
      if (!mk || pending <= 0) continue;
      if (!minMonth || mk < minMonth) minMonth = mk;
      if (!maxMonth || mk > maxMonth) maxMonth = mk;
      const bucket = revenueByMonth.get(mk) ?? {total:0,pago:0,pendente:0,count:0};
      bucket.pendente += pending;
      revenueByMonth.set(mk,bucket);
    }
  }

  if (!minMonth || !maxMonth) return [];

  const allMonths = enumerateMonthKeys(minMonth, maxMonth);
  let faturamentoAcc = 0;

  return allMonths.map((monthKey) => {
    const rev = revenueByMonth.get(monthKey) ?? {
      total: 0,
      pago: 0,
      pendente: 0,
      count: 0,
    };
    const cost = costByMonth.get(monthKey) ?? { previsto: 0, realizado: 0 };
    faturamentoAcc += rev.total;

    return {
      monthKey,
      label: formatMonthLabel(monthKey),
      faturamentoMedido: Math.round(rev.total * 100) / 100,
      faturamentoPago: Math.round(rev.pago * 100) / 100,
      faturamentoPendente: Math.round(rev.pendente * 100) / 100,
      custoPrevisto: Math.round(cost.previsto * 100) / 100,
      custoRealizado: Math.round(cost.realizado * 100) / 100,
      saldoMes: Math.round((rev.total - cost.realizado) * 100) / 100,
      faturamentoAcumulado: Math.round(faturamentoAcc * 100) / 100,
      medicoesCount: rev.count,
    };
  });
}

/** Single monthly view for the dashboard and executive report. */
export function buildReconciledMonthlyObra(
  obra: Obra,
  settledEntries: Lancamento[],
  provisions: Lancamento[],
  dateFrom = '',
  dateTo = ''
): Obra {
  const openMeasurements = obra.lancamentos
    .filter(entry => entry.type === 'receita' && entry.status === 'Pendente')
    .map(entry => ({
      ...entry,
      amount: Math.max(0, Math.round(entry.amount * 100) - Math.round((entry.receivedAmount ?? 0) * 100)) / 100,
      receivedAmount: 0,
    }))
    .filter(entry => entry.amount > 0);
  return buildDateFilteredObra({
    ...obra,
    lancamentos: [...settledEntries, ...provisions, ...openMeasurements],
  }, dateFrom, dateTo);
}

export function computeReceivedMonthlyBillingSeries(obra: Obra): MonthlyBillingPoint[] {
  let receivedCents = 0;
  return computeMonthlyBillingSeries([obra]).map(point => {
    receivedCents += Math.round(point.faturamentoPago * 100);
    return {
      ...point,
      faturamentoMedido: point.faturamentoPago,
      faturamentoAcumulado: receivedCents / 100,
      saldoMes: (Math.round(point.faturamentoPago * 100) - Math.round(point.custoRealizado * 100)) / 100,
    };
  });
}

export function computeExpenseReport(
  obras: Obra[],
  filter: ExpenseReportFilter = {}
): ExpenseReportData {
  const obraIdFilter = filter.obraId && filter.obraId !== 'todas' ? filter.obraId : undefined;
  const monthFrom = filter.monthFrom?.trim() || undefined;
  const monthTo = filter.monthTo?.trim() || undefined;
  const categoryFilter =
    filter.category && filter.category !== 'todas' ? filter.category : undefined;
  const entryTypeFilter =
    filter.entryType && filter.entryType !== 'todos' ? filter.entryType : undefined;
  const statusFilter =
    filter.status && filter.status !== 'todos' ? filter.status : undefined;

  const scopedObras = obraIdFilter
    ? obras.filter((o) => o.id === obraIdFilter)
    : obras;

  const hasMonthRange = Boolean(monthFrom || monthTo);
  const inMonthRange = (mk: string | null): boolean => {
    if (!mk) return !hasMonthRange;
    if (monthFrom && mk < monthFrom) return false;
    if (monthTo && mk > monthTo) return false;
    return true;
  };

  const items: ExpenseReportItemRow[] = [];
  const byObra: ExpenseReportObraRow[] = [];

  const categoryBuckets = new Map<
    string,
    {
      previsto: number;
      lancamentosPrevistos: number;
      realizado: number;
      pago: number;
      pendente: number;
      itensCount: number;
    }
  >();

  for (const pillar of CORE_COST_PILLARS) {
    categoryBuckets.set(pillar, {
      previsto: 0,
      lancamentosPrevistos: 0,
      realizado: 0,
      pago: 0,
      pendente: 0,
      itensCount: 0,
    });
  }

  const supplierBuckets = new Map<
    string,
    {
      supplier: string;
      realizadoTotal: number;
      previstoTotal: number;
      pagoTotal: number;
      pendenteTotal: number;
      itensCount: number;
    }
  >();

  const receitaByMonth = new Map<string, number>();

  let receitaContratadaTotal = 0;
  let receitaMedidaTotal = 0;
  let receitaRecebidaTotal = 0;
  let receitaAReceberTotal = 0;
  let resultadoBaseTotal = 0;
  let orcamentoBaseTotal = 0;
  let aditivosPrevistosTotal = 0;
  let realizadoTotal = 0;
  let pagoTotal = 0;
  let pendenteTotal = 0;
  let realizadosCount = 0;
  let previstosCount = 0;

  for (const obra of scopedObras) {
    const primaryCc = obra.costCenters[0];
    const ccMap = new Map(obra.costCenters.map((cc) => [cc.id, cc]));

    const ccCode =
      obra.costCenters.length <= 1
        ? primaryCc?.code ?? 'CC-01'
        : obra.costCenters.map((c) => c.code).join(', ');
    const ccName =
      obra.costCenters.length <= 1
        ? primaryCc?.name ?? 'Centro de Custo da Obra'
        : `${obra.costCenters.length} Centros`;

    let obraReceitaMedida = 0;
    let obraReceitaRecebida = 0;
    for (const l of obra.lancamentos) {
      if (l.type !== 'receita') continue;
      const mk = toMonthKey(l.date);
      if (hasMonthRange && !inMonthRange(mk)) continue;
      obraReceitaMedida += l.amount;
      const recebido = l.receivedAmount ?? (l.status === 'Pago' ? l.amount : 0);
      obraReceitaRecebida += recebido;
      if (!obra.reportingMeasurements && !obra.reportingPendingReceipts && l.status !== 'Pago') receitaAReceberTotal += l.receivableAmount ?? Math.max(0, l.amount - recebido);
      if (mk) {
        receitaByMonth.set(mk, (receitaByMonth.get(mk) ?? 0) + l.amount);
      }
    }

    if(obra.reportingCashReceipts) {
      obraReceitaRecebida = obra.reportingCashReceipts.filter(e=>!hasMonthRange||inMonthRange(toMonthKey(e.date)))
        .reduce((sum,e)=>sum+Math.round(e.amount*100),0)/100;
    }
    if (obra.reportingMeasurements) {
      const measured = obra.reportingMeasurements.filter(l => l.type === 'receita' && (!hasMonthRange || inMonthRange(toMonthKey(l.date))));
      obraReceitaMedida = measured.reduce((sum, l) => sum + l.amount, 0);
      receitaAReceberTotal += (obra.reportingPendingReceipts ?? measured).filter(l => l.status !== 'Pago' && (!hasMonthRange || inMonthRange(toMonthKey(l.receivableDate || l.date)))).reduce((sum, l) => sum + (l.receivableAmount ?? Math.max(0, l.amount - (l.receivedAmount ?? 0))), 0);
    }
    if(!obra.reportingMeasurements&&obra.reportingPendingReceipts) receitaAReceberTotal+=obra.reportingPendingReceipts.filter(l=>!hasMonthRange||inMonthRange(toMonthKey(l.receivableDate||l.date))).reduce((sum,l)=>sum+(l.receivableAmount||0),0);
    const variableContract = obra.contractMode === 'variable';
    const obraReceitaContratada = variableContract ? 0 : Math.max(0, obra.contractValue);
    const obraResultadoBase = obra.financialBasis === 'cash' ? obraReceitaRecebida : variableContract || obra.reportingYear ? obraReceitaMedida : obraReceitaContratada;
    resultadoBaseTotal += obraResultadoBase;
    receitaContratadaTotal += obraReceitaContratada;
    receitaMedidaTotal += obraReceitaMedida;
    receitaRecebidaTotal += obraReceitaRecebida;

    const obraBaseBudget = 0;

    let obraAditivos = 0;
    let obraRealizado = 0;
    let obraPago = 0;
    let obraPendente = 0;
    let obraItens = 0;

    for (const l of obra.lancamentos) {
      if (l.type === 'receita' || isTaxProvisionEntry(l)) continue;
      if (entryTypeFilter && l.type !== entryTypeFilter) continue;
      if (statusFilter && l.status !== statusFilter) continue;

      const mk = toMonthKey(l.date) ?? '';
      if (hasMonthRange && !inMonthRange(mk || null)) continue;

      const matchedCc = l.costCenterId ? ccMap.get(l.costCenterId) : primaryCc;
      const cat = l.costCategory?.trim() || matchedCc?.category?.trim() || 'Geral';
      if (categoryFilter && cat !== categoryFilter) continue;

      const rowCcCode = matchedCc?.code ?? ccCode;
      const rowCcName = matchedCc?.name ?? ccName;

      const computedUnitPrice =
        l.unitPrice !== undefined
          ? l.unitPrice
          : l.quantity && l.quantity > 0
          ? Math.round((l.amount / l.quantity) * 100) / 100
          : undefined;

      items.push({
        id: l.id,
        obraId: obra.id,
        obraCode: obra.code,
        obraName: obra.name,
        ccCode: rowCcCode,
        ccName: rowCcName,
        category: cat,
        type: l.type,
        date: l.date,
        monthKey: mk,
        description: l.description,
        unit: l.unit,
        quantity: l.quantity,
        unitPrice: computedUnitPrice,
        supplierOrClient: l.supplierOrClient,
        documentNumber: l.documentNumber,
        status: l.status,
        amount: l.amount,
      });

      obraItens += 1;

      const catBucket = categoryBuckets.get(cat) ?? {
        previsto: 0,
        lancamentosPrevistos: 0,
        realizado: 0,
        pago: 0,
        pendente: 0,
        itensCount: 0,
      };
      catBucket.itensCount += 1;

      const supplierDisplay = l.supplierOrClient?.trim() || 'Não informado';
      const supplierKey = supplierDisplay.toLowerCase();
      const supBucket = supplierBuckets.get(supplierKey) ?? {
        supplier: supplierDisplay,
        realizadoTotal: 0,
        previstoTotal: 0,
        pagoTotal: 0,
        pendenteTotal: 0,
        itensCount: 0,
      };
      supBucket.itensCount += 1;

      if (l.type === 'custo_previsto') {
        obraAditivos += l.amount;
        previstosCount += 1;
        catBucket.lancamentosPrevistos += l.amount;
        supBucket.previstoTotal += l.amount;
      } else {
        obraRealizado += l.amount;
        realizadosCount += 1;
        catBucket.realizado += l.amount;
        supBucket.realizadoTotal += l.amount;
        if (l.status === 'Pago') {
          obraPago += l.amount;
          catBucket.pago += l.amount;
          supBucket.pagoTotal += l.amount;
        } else {
          obraPendente += l.amount;
          catBucket.pendente += l.amount;
          supBucket.pendenteTotal += l.amount;
        }
      }
      categoryBuckets.set(cat, catBucket);
      supplierBuckets.set(supplierKey, supBucket);
    }

    if (obra.reportingPendingCosts) {
      obraPendente += obra.reportingPendingCosts.filter(l =>
        (!entryTypeFilter || l.type === entryTypeFilter) &&
        (!statusFilter || l.status === statusFilter) &&
        (!hasMonthRange || inMonthRange(toMonthKey(l.date))) &&
        (!categoryFilter || (l.costCategory || ccMap.get(l.costCenterId ?? '')?.category || 'Geral') === categoryFilter)
      ).reduce((sum, l) => sum + l.amount, 0);
    }
    const obraBaseRounded = Math.round(obraBaseBudget * 100) / 100;
    const obraAditivosRounded = Math.round(obraAditivos * 100) / 100;
    const obraPrevistoTotal = Math.round((obraBaseRounded + obraAditivosRounded) * 100) / 100;
    const obraRealizadoRounded = Math.round(obraRealizado * 100) / 100;
    const obraDesvio = obraPrevistoTotal > 0 ? Math.round((obraPrevistoTotal - obraRealizadoRounded) * 100) / 100 : 0;
    const obraPct = obraPrevistoTotal > 0 ? Math.round((obraRealizadoRounded / obraPrevistoTotal) * 1000) / 10 : 0;

    const obraResultadoRealizado =
      Math.round((obraResultadoBase - obraRealizadoRounded) * 100) / 100;
    const obraMargemRealizada =
      obraResultadoBase > 0
        ? Math.round((obraResultadoRealizado / obraResultadoBase) * 1000) / 10
        : obraResultadoRealizado < 0
        ? -100
        : 0;

    let situacao: CentroCustoSituacao = 'no_orcamento';
    if (obraPrevistoTotal > 0 && obraRealizadoRounded > obraPrevistoTotal + 0.005) {
      situacao = 'estourado';
    } else if (obraPrevistoTotal > 0 && obraRealizadoRounded / obraPrevistoTotal >= 0.9) {
      situacao = 'atencao';
    }

    orcamentoBaseTotal += obraBaseRounded;
    aditivosPrevistosTotal += obraAditivosRounded;
    realizadoTotal += obraRealizadoRounded;
    pagoTotal += Math.round(obraPago * 100) / 100;
    pendenteTotal += Math.round(obraPendente * 100) / 100;

    byObra.push({
      variableContract,
      obraId: obra.id,
      obraCode: obra.code,
      obraName: obra.name,
      client: obra.client,
      status: obra.status,
      ccCode,
      ccName,
      receitaContratada: Math.round(obraReceitaContratada * 100) / 100,
      receitaMedida: Math.round(obraReceitaMedida * 100) / 100,
      receitaRecebida: Math.round(obraReceitaRecebida * 100) / 100,
      orcamentoBase: obraBaseRounded,
      aditivosPrevistos: obraAditivosRounded,
      previstoTotal: obraPrevistoTotal,
      realizadoTotal: obraRealizadoRounded,
      pagoTotal: Math.round(obraPago * 100) / 100,
      pendenteTotal: Math.round(obraPendente * 100) / 100,
      desvio: obraDesvio,
      percentualExecutado: obraPct,
      resultadoRealizado: obraResultadoRealizado,
      margemRealizadaPercent: obraMargemRealizada,
      statusResultado: getResultadoStatus(obraResultadoRealizado),
      situacao,
      itensCount: obraItens,
    });
  }

  items.sort((a, b) => b.date.localeCompare(a.date));

  const coreSet = new Set<string>(CORE_COST_PILLARS);
  const byCategory: ExpenseReportCategoryRow[] = [];
  const totalRealizadoForShare = Math.round(realizadoTotal * 100) / 100;

  for (const [category, stats] of categoryBuckets.entries()) {
    const isCorePillar = coreSet.has(category);
    if (category === 'Geral' && stats.realizado === 0 && stats.itensCount === 0) {
      continue;
    }
    if (
      !isCorePillar &&
      stats.previsto === 0 &&
      stats.lancamentosPrevistos === 0 &&
      stats.realizado === 0 &&
      stats.itensCount === 0
    ) {
      continue;
    }
    if (categoryFilter && category !== categoryFilter) {
      continue;
    }
    const orcBase = Math.round(stats.previsto * 100) / 100;
    const lancPrev = Math.round(stats.lancamentosPrevistos * 100) / 100;
    const prev = Math.round((orcBase + lancPrev) * 100) / 100;
    const real = Math.round(stats.realizado * 100) / 100;
    const desvio = Math.round((prev - real) * 100) / 100;
    const part =
      totalRealizadoForShare > 0
        ? Math.round((real / totalRealizadoForShare) * 1000) / 10
        : 0;
    const exec =
      prev > 0 ? Math.round((real / prev) * 1000) / 10 : real > 0 ? 100 : 0;

    byCategory.push({
      category,
      isCorePillar,
      orcamentoBase: orcBase,
      previsto: prev,
      lancamentosPrevistos: lancPrev,
      realizado: real,
      pago: Math.round(stats.pago * 100) / 100,
      pendente: Math.round(stats.pendente * 100) / 100,
      desvio,
      participacaoRealizadoPercent: part,
      percentualExecutado: exec,
      itensCount: stats.itensCount,
    });
  }

  byCategory.sort((a, b) => {
    if (b.realizado !== a.realizado) return b.realizado - a.realizado;
    if (b.previsto !== a.previsto) {
      return b.previsto - a.previsto;
    }
    if (a.isCorePillar !== b.isCorePillar) return a.isCorePillar ? -1 : 1;
    return a.category.localeCompare(b.category, 'pt-BR');
  });

  const bySupplier: ExpenseReportSupplierRow[] = Array.from(supplierBuckets.values())
    .map((s) => {
      const real = Math.round(s.realizadoTotal * 100) / 100;
      return {
        supplier: s.supplier,
        realizadoTotal: real,
        previstoTotal: Math.round(s.previstoTotal * 100) / 100,
        pagoTotal: Math.round(s.pagoTotal * 100) / 100,
        pendenteTotal: Math.round(s.pendenteTotal * 100) / 100,
        itensCount: s.itensCount,
        participacaoRealizadoPercent:
          totalRealizadoForShare > 0
            ? Math.round((real / totalRealizadoForShare) * 1000) / 10
            : 0,
      };
    })
    .sort((a, b) => b.realizadoTotal - a.realizadoTotal || b.previstoTotal - a.previstoTotal);

  // Monthly Previsto (Metas) vs Realizado (Gasto) series in scope
  const byMonth: ExpenseReportMonthRow[] = [];
  if (!categoryFilter && !statusFilter && !entryTypeFilter) {
    const timeline = computePortfolioCostTimeline(scopedObras).filter((pt) =>
      inMonthRange(pt.monthKey)
    );
    let prevAcc = 0;
    let realAcc = 0;
    for (const pt of timeline) {
      prevAcc += pt.previstoPeriodo;
      realAcc += pt.realizadoPeriodo;
      const revMonth = Math.round((receitaByMonth.get(pt.monthKey) ?? 0) * 100) / 100;
      byMonth.push({
        monthKey: pt.monthKey,
        label: pt.label,
        orcamentoBasePeriodo: pt.orcamentoBasePeriodo,
        lancamentosPrevistosPeriodo: pt.lancamentoPrevistoPeriodo,
        previstoPeriodo: pt.previstoPeriodo,
        realizadoPeriodo: pt.realizadoPeriodo,
        desvioPeriodo: Math.round((pt.previstoPeriodo - pt.realizadoPeriodo) * 100) / 100,
        receitaMedidaPeriodo: revMonth,
        saldoCaixaPeriodo: Math.round((revMonth - pt.realizadoPeriodo) * 100) / 100,
        previstoAcumulado: Math.round(prevAcc * 100) / 100,
        realizadoAcumulado: Math.round(realAcc * 100) / 100,
        desvioAcumulado: Math.round((prevAcc - realAcc) * 100) / 100,
      });
    }
  } else {
    const monthMap = new Map<string, { previsto: number; realizado: number }>();
    for (const item of items) {
      if (!item.monthKey) continue;
      const b = monthMap.get(item.monthKey) ?? { previsto: 0, realizado: 0 };
      if (item.type === 'custo_previsto') {
        b.previsto += item.amount;
      } else {
        b.realizado += item.amount;
      }
      monthMap.set(item.monthKey, b);
    }
    const keys = Array.from(monthMap.keys()).sort();
    let prevAcc = 0;
    let realAcc = 0;
    for (const mk of keys) {
      const b = monthMap.get(mk)!;
      const prev = Math.round(b.previsto * 100) / 100;
      const real = Math.round(b.realizado * 100) / 100;
      const revMonth = Math.round((receitaByMonth.get(mk) ?? 0) * 100) / 100;
      prevAcc += prev;
      realAcc += real;
      byMonth.push({
        monthKey: mk,
        label: formatMonthLabel(mk),
        orcamentoBasePeriodo: 0,
        lancamentosPrevistosPeriodo: prev,
        previstoPeriodo: prev,
        realizadoPeriodo: real,
        desvioPeriodo: Math.round((prev - real) * 100) / 100,
        receitaMedidaPeriodo: revMonth,
        saldoCaixaPeriodo: Math.round((revMonth - real) * 100) / 100,
        previstoAcumulado: Math.round(prevAcc * 100) / 100,
        realizadoAcumulado: Math.round(realAcc * 100) / 100,
        desvioAcumulado: Math.round((prevAcc - realAcc) * 100) / 100,
      });
    }
  }

  const receitaContratadaRounded = Math.round(receitaContratadaTotal * 100) / 100;
  const receitaMedidaRounded = Math.round(receitaMedidaTotal * 100) / 100;
  const receitaRecebidaRounded = Math.round(receitaRecebidaTotal * 100) / 100;
  const receitaAReceberRounded = Math.round(receitaAReceberTotal * 100) / 100;

  const orcamentoBaseRounded = Math.round(orcamentoBaseTotal * 100) / 100;
  const aditivosRounded = Math.round(aditivosPrevistosTotal * 100) / 100;
  const previstoTotal = Math.round((orcamentoBaseRounded + aditivosRounded) * 100) / 100;
  const realizadoRounded = Math.round(realizadoTotal * 100) / 100;
  const comprometidoRounded = realizadoRounded;
  const pagoRounded = Math.round(pagoTotal * 100) / 100;
  const pendenteRounded = Math.round(pendenteTotal * 100) / 100;
  const realizadoComparavel = byObra.filter(row => row.previstoTotal > 0).reduce((sum, row) => sum + row.realizadoTotal, 0);
  const desvioTotal = Math.round((previstoTotal - realizadoComparavel) * 100) / 100;
  const desvioProjetadoTotal = desvioTotal;
  const percentualExecutado = previstoTotal > 0 ? Math.round((realizadoComparavel / previstoTotal) * 1000) / 10 : 0;

  const hasVariableContracts = scopedObras.some(obra => obra.contractMode === 'variable');
  const resultadoPrevistoTotal = hasVariableContracts ? 0 : Math.round((receitaContratadaRounded - previstoTotal) * 100) / 100;
  const resultadoRealizadoTotal =
    Math.round((resultadoBaseTotal - realizadoRounded) * 100) / 100;
  const margemPrevistaPercent =
    receitaContratadaRounded > 0
      ? Math.round((resultadoPrevistoTotal / receitaContratadaRounded) * 1000) / 10
      : 0;
  const margemRealizadaPercent =
    resultadoBaseTotal > 0
      ? Math.round((resultadoRealizadoTotal / resultadoBaseTotal) * 1000) / 10
      : resultadoRealizadoTotal < 0
      ? -100
      : 0;

  return {
    filter,
    hasVariableContracts,
    totalObras: scopedObras.length,
    receitaContratadaTotal: receitaContratadaRounded,
    receitaMedidaTotal: receitaMedidaRounded,
    receitaRecebidaTotal: receitaRecebidaRounded,
    receitaAReceberTotal: receitaAReceberRounded,
    orcamentoBaseTotal: orcamentoBaseRounded,
    aditivosPrevistosTotal: aditivosRounded,
    previstoTotal,
    realizadoTotal: realizadoRounded,
    comprometidoTotal: comprometidoRounded,
    pagoTotal: pagoRounded,
    pendenteTotal: pendenteRounded,
    desvioTotal,
    desvioProjetadoTotal,
    percentualExecutado,
    resultadoPrevistoTotal,
    resultadoRealizadoTotal,
    margemPrevistaPercent,
    margemRealizadaPercent,
    statusResultadoTotal: getResultadoStatus(resultadoRealizadoTotal),
    saldoCaixaMedido: Math.round((receitaMedidaRounded - realizadoRounded) * 100) / 100,
    saldoCaixaReal: Math.round((receitaRecebidaRounded - pagoRounded) * 100) / 100,
    realizadosCount,
    previstosCount,
    byObra,
    byCategory,
    bySupplier,
    byMonth,
    items,
  };
}

export function exportExpenseReportToCsv(report: ExpenseReportData): string {
  const lines: string[] = [];

  lines.push(['RELATORIO GERENCIAL DE CONTROLADORIA - PREVISTO VS REALIZADO'].map(escapeCsvCell).join(';'));
  lines.push(
    [
      'Obras no Escopo',
      report.totalObras,
      'Receita Contratada (R$)',
      report.receitaContratadaTotal.toFixed(2),
      'Receita Medida (R$)',
      report.receitaMedidaTotal.toFixed(2),
      'Valor Previsto (R$)',
      report.previstoTotal.toFixed(2),
      'Valor Gasto Realizado (R$)',
      report.realizadoTotal.toFixed(2),
      'Saldo Previsto - Gasto (R$)',
      report.desvioTotal.toFixed(2),
      'Resultado Realizado (R$)',
      report.resultadoRealizadoTotal.toFixed(2),
      'Margem Real (%)',
      report.margemRealizadaPercent.toFixed(1),
      'Executado (%)',
      report.percentualExecutado.toFixed(1),
    ]
      .map(escapeCsvCell)
      .join(';')
  );

  lines.push('');
  lines.push(['RESUMO POR OBRA E CENTRO DE CUSTO UNICO'].map(escapeCsvCell).join(';'));
  lines.push(
    [
      'Codigo Obra',
      'Obra',
      'Cliente',
      'Codigo CC',
      'Centro de Custo Unico',
      'Contrato (R$)',
      'Medido (R$)',
      'Valor Previsto (R$)',
      'Valor Gasto Realizado (R$)',
      'Saldo (R$)',
      'Resultado (R$)',
      'Margem (%)',
      'Executado (%)',
      'Situacao CC',
    ]
      .map(escapeCsvCell)
      .join(';')
  );

  for (const row of report.byObra) {
    lines.push(
      [
        row.obraCode,
        row.obraName,
        row.client,
        row.ccCode,
        row.ccName,
        row.variableContract ? 'Por medição' : row.receitaContratada.toFixed(2),
        row.receitaMedida.toFixed(2),
        row.previstoTotal.toFixed(2),
        row.realizadoTotal.toFixed(2),
        row.desvio.toFixed(2),
        row.resultadoRealizado.toFixed(2),
        row.margemRealizadaPercent.toFixed(1),
        row.percentualExecutado.toFixed(1),
        row.situacao,
      ]
        .map(escapeCsvCell)
        .join(';')
    );
  }

  lines.push('');
  lines.push(['RESUMO POR NATUREZA / CATEGORIA DE CUSTO'].map(escapeCsvCell).join(';'));
  lines.push(
    [
      'Categoria',
      'Valor Previsto (R$)',
      'Valor Gasto Realizado (R$)',
      'Pago (R$)',
      'Pendente (R$)',
      'Saldo (R$)',
      'Participacao Realizado (%)',
      'Qtd. Itens',
    ]
      .map(escapeCsvCell)
      .join(';')
  );

  for (const cat of report.byCategory) {
    lines.push(
      [
        cat.category,
        cat.previsto.toFixed(2),
        cat.realizado.toFixed(2),
        cat.pago.toFixed(2),
        cat.pendente.toFixed(2),
        cat.desvio.toFixed(2),
        cat.participacaoRealizadoPercent.toFixed(1),
        cat.itensCount,
      ]
        .map(escapeCsvCell)
        .join(';')
    );
  }

  lines.push('');
  lines.push(['CURVA ABC POR FORNECEDOR / CREDOR'].map(escapeCsvCell).join(';'));
  lines.push(
    [
      'Fornecedor',
      'Qtd. Itens',
      'Valor Gasto Realizado (R$)',
      'Pago (R$)',
      'Pendente (R$)',
      'Valor Previsto (R$)',
      'Participacao Realizado (%)',
    ]
      .map(escapeCsvCell)
      .join(';')
  );

  for (const sup of report.bySupplier) {
    lines.push(
      [
        sup.supplier,
        sup.itensCount,
        sup.realizadoTotal.toFixed(2),
        sup.pagoTotal.toFixed(2),
        sup.pendenteTotal.toFixed(2),
        sup.previstoTotal.toFixed(2),
        sup.participacaoRealizadoPercent.toFixed(1),
      ]
        .map(escapeCsvCell)
        .join(';')
    );
  }

  lines.push('');
  lines.push(['EXTRATO DISCRIMINADO - CUSTO PREVISTO VS CUSTO REALIZADO'].map(escapeCsvCell).join(';'));
  lines.push(
    [
      'Data',
      'Tipo',
      'Obra',
      'Centro de Custo Unico',
      'Natureza / Categoria',
      'Discriminacao',
      'Unidade',
      'Quantidade',
      'Valor Unitario (R$)',
      'Fornecedor',
      'Documento',
      'Status',
      'Custo Previsto (R$)',
      'Custo Realizado Gasto (R$)',
    ]
      .map(escapeCsvCell)
      .join(';')
  );

  for (const item of report.items) {
    lines.push(
      [
        item.date,
        item.type === 'custo_realizado' ? 'Custo Realizado (Gasto)' : 'Custo Previsto',
        `${item.obraCode} - ${item.obraName}`,
        `${item.ccCode} - ${item.ccName}`,
        item.category,
        item.description,
        item.unit ?? '',
        item.quantity !== undefined ? String(item.quantity) : '',
        item.unitPrice !== undefined ? item.unitPrice.toFixed(2) : '',
        item.supplierOrClient,
        item.documentNumber,
        item.status,
        item.type === 'custo_previsto' ? item.amount.toFixed(2) : '0.00',
        item.type === 'custo_realizado' ? item.amount.toFixed(2) : '0.00',
      ]
        .map(escapeCsvCell)
        .join(';')
    );
  }

  return `\uFEFF${lines.join('\r\n')}`;
}

export type TrendDirection = 'up' | 'down' | 'flat';

export interface PortfolioKpiMetrics {
  hasVariableContracts?: boolean;
  variableCount: number;
  receitaMedidaVariavel: number;
  budgetedCount: number;
  custoComparavel: number;
  custoSemOrcamento: number;
  semOrcamentoCount: number;
  receitaContratada: number;
  receitaMedida: number;
  receitaAMedir: number;
  percentualMedido: number;
  receitaRecebida: number;
  receitaAReceber: number;
  percentualRecebidoSobreMedido: number;
  receitaTrend: TrendDirection;
  custoPrevisto: number;
  percentualPrevistoSobreContrato: number;
  margemPrevista: number;
  margemPrevistaPercent: number;
  custoRealizado: number;
  custoPago: number;
  custoAPagar: number;
  percentualPagoSobreGasto: number;
  custoVariacaoPrevistoPercent: number;
  custoTrend: TrendDirection;
  saldoOrcamentario: number;
  percentualExecucaoPrevisto: number;
  percentualConsumoContrato: number;
  resultadoRealizado: number;
  margemRealizadaPercent: number;
  margemVariacaoPp: number;
  margemTrend: TrendDirection;
  pendenciasFinanceirasTotal: number;
  pendenciasAPagarCount: number;
  pendenciasAReceberCount: number;
  pendenciasCount: number;
  pendenciasSobreContratoPercent: number;
  saldoLiquidoPendencias: number;
  pendenciasTrend: TrendDirection;
  economiaVsPrevisto: number;
  caixaReal: number;
  caixaMedido: number;
  statusConsolidado: ResultadoStatus;
  totalObras: number;
  obrasEmLucro: number;
  obrasEmPrejuizo: number;
  obrasEquilibrio: number;
  estouradosCount: number;
  atencaoCount: number;
  noOrcamentoCount: number;
  lancamentosCount: number;
  credoresCount: number;
  composition: {
    gastoPercent: number;
    previstoRestante: number;
    previstoRestantePercent: number;
    margemLivre: number;
    margemLivrePercent: number;
    excessoSobreContrato: number;
    excessoPercent: number;
  };
}

export function computePortfolioKpiMetrics(obras: Obra[]): PortfolioKpiMetrics {
  const portfolio = computePortfolioSummary(obras);
  const report = computeExpenseReport(obras, {});
  const alerts = getCriticalCostCenters(obras);

  const receitaContratada = portfolio.receitaTotalContratada;
  const receitaMedida = report.receitaMedidaTotal;
  const receitaMedidaVariavel = report.byObra.filter(row => row.variableContract).reduce((sum, row) => sum + row.receitaMedida, 0);
  const receitaMedidaFixa = receitaMedida - receitaMedidaVariavel;
  const receitaAMedir = Math.max(0, Math.round((receitaContratada - receitaMedidaFixa) * 100) / 100);
  const percentualMedido = receitaContratada > 0 ? Math.round((receitaMedidaFixa / receitaContratada) * 1000) / 10 : 0;
  const receitaTrend: TrendDirection = percentualMedido > 0.05 ? 'up' : 'flat';

  const receitaRecebida = report.receitaRecebidaTotal;
  const receitaAReceber = report.receitaAReceberTotal;
  const percentualRecebidoSobreMedido =
    receitaMedida > 0 ? Math.round((receitaRecebida / receitaMedida) * 1000) / 10 : 0;

  const custoPrevisto = portfolio.custoTotalPrevisto;
  const percentualPrevistoSobreContrato =
    receitaContratada > 0 ? Math.round((custoPrevisto / receitaContratada) * 1000) / 10 : 0;
  const margemPrevista = Math.round((receitaContratada - custoPrevisto) * 100) / 100;
  const margemPrevistaPercent =
    receitaContratada > 0 ? Math.round((margemPrevista / receitaContratada) * 1000) / 10 : 0;

  const custoRealizado = portfolio.custoTotalRealizado;
  const budgetedRows = report.byObra.filter(row => row.previstoTotal > 0);
  const custoComparavel = budgetedRows.reduce((sum, row) => sum + row.realizadoTotal, 0);
  const custoSemOrcamento = Math.round((custoRealizado - custoComparavel) * 100) / 100;
  const custoPago = report.pagoTotal;
  const custoAPagar = report.pendenteTotal;
  const percentualPagoSobreGasto =
    custoRealizado > 0 ? Math.round((custoPago / custoRealizado) * 1000) / 10 : 0;
  const custoVariacaoPrevistoPercent =
    custoPrevisto > 0
      ? Math.round(((custoComparavel - custoPrevisto) / custoPrevisto) * 1000) / 10
      : 0;
  const custoTrend: TrendDirection =
    custoVariacaoPrevistoPercent > 0.05
      ? 'up'
      : custoVariacaoPrevistoPercent < -0.05
      ? 'down'
      : 'flat';

  const saldoOrcamentario = portfolio.desvioTotalOrcamentario;
  const percentualExecucaoPrevisto =
    custoPrevisto > 0
      ? Math.round((custoComparavel / custoPrevisto) * 1000) / 10
      : 0;
  const percentualConsumoContrato =
    receitaContratada > 0 ? Math.round((custoRealizado / receitaContratada) * 1000) / 10 : 0;

  const resultadoRealizado = portfolio.resultadoTotalRealizado;
  const margemRealizadaPercent = Math.round(portfolio.margemConsolidadaPercent * 10) / 10;
  const margemVariacaoPp = Math.round((margemRealizadaPercent - margemPrevistaPercent) * 10) / 10;
  const margemTrend: TrendDirection =
    margemVariacaoPp > 0.05 ? 'up' : margemVariacaoPp < -0.05 ? 'down' : 'flat';
  const economiaVsPrevisto = Math.round((resultadoRealizado - margemPrevista) * 100) / 100;

  let pendenciasAPagarCount = 0;
  let pendenciasAReceberCount = 0;
  for (const obra of obras) {
    pendenciasAPagarCount += (obra.reportingPendingCosts ?? obra.lancamentos).filter(l => l.type === 'custo_realizado' && l.status === 'Pendente' && !isTaxProvisionEntry(l)).length;
    pendenciasAReceberCount += (obra.reportingPendingReceipts ?? obra.reportingMeasurements ?? obra.lancamentos).filter(l => l.type === 'receita' && l.status !== 'Pago').length;
  }
  const pendenciasFinanceirasTotal = Math.round((custoAPagar + receitaAReceber) * 100) / 100;
  const pendenciasCount = pendenciasAPagarCount + pendenciasAReceberCount;
  const pendenciasSobreContratoPercent =
    receitaContratada > 0
      ? Math.round((pendenciasFinanceirasTotal / receitaContratada) * 1000) / 10
      : 0;
  const saldoLiquidoPendencias = Math.round((receitaAReceber - custoAPagar) * 100) / 100;
  const pendenciasTrend: TrendDirection =
    pendenciasFinanceirasTotal <= 0
      ? 'flat'
      : saldoLiquidoPendencias > 0.005
      ? 'up'
      : saldoLiquidoPendencias < -0.005
      ? 'down'
      : 'flat';

  const estouradosCount = alerts.filter((a) => a.situacao === 'estourado').length;
  const atencaoCount = alerts.filter((a) => a.situacao === 'atencao').length;
  const budgetedIds = new Set(budgetedRows.map(row => row.obraId));
  const semOrcamentoCount = obras.filter(o => !budgetedIds.has(o.id)).length;
  const totalCcCount = obras.filter(o => budgetedIds.has(o.id)).reduce((acc, o) => acc + o.costCenters.length, 0);
  const noOrcamentoCount = Math.max(0, totalCcCount - estouradosCount - atencaoCount);

  const lancamentosCount = obras.reduce((acc, o) => acc + o.lancamentos.length, 0);
  const obrasEquilibrio = Math.max(
    0,
    portfolio.totalObras - portfolio.obrasEmLucro - portfolio.obrasEmPrejuizo
  );

  const previstoRestante = Math.max(0, Math.round((custoPrevisto - custoRealizado) * 100) / 100);
  const margemLivre = Math.max(
    0,
    Math.round((receitaContratada - Math.max(custoPrevisto, custoRealizado)) * 100) / 100
  );
  const excessoSobreContrato = Math.max(
    0,
    Math.round((custoRealizado - receitaContratada) * 100) / 100
  );

  const base = Math.max(receitaContratada, custoPrevisto, custoRealizado);
  const gastoDentroContrato =
    receitaContratada > 0 ? Math.min(custoRealizado, receitaContratada) : custoRealizado;
  const gastoPercent = base > 0 ? Math.round((gastoDentroContrato / base) * 1000) / 10 : 0;
  const previstoRestantePercent = base > 0 ? Math.round((previstoRestante / base) * 1000) / 10 : 0;
  const margemLivrePercent = base > 0 ? Math.round((margemLivre / base) * 1000) / 10 : 0;
  const excessoPercent = base > 0 ? Math.round((excessoSobreContrato / base) * 1000) / 10 : 0;

  return {
    hasVariableContracts: obras.some(obra => obra.contractMode === 'variable'),
    variableCount: obras.filter(obra => obra.contractMode === 'variable').length,
    receitaMedidaVariavel,
    budgetedCount: budgetedRows.length,
    custoComparavel,
    custoSemOrcamento,
    semOrcamentoCount,
    receitaContratada,
    receitaMedida,
    receitaAMedir,
    percentualMedido,
    receitaRecebida,
    receitaAReceber,
    percentualRecebidoSobreMedido,
    receitaTrend,
    custoPrevisto,
    percentualPrevistoSobreContrato,
    margemPrevista,
    margemPrevistaPercent,
    custoRealizado,
    custoPago,
    custoAPagar,
    percentualPagoSobreGasto,
    custoVariacaoPrevistoPercent,
    custoTrend,
    saldoOrcamentario,
    percentualExecucaoPrevisto,
    percentualConsumoContrato,
    resultadoRealizado,
    margemRealizadaPercent,
    margemVariacaoPp,
    margemTrend,
    pendenciasFinanceirasTotal,
    pendenciasAPagarCount,
    pendenciasAReceberCount,
    pendenciasCount,
    pendenciasSobreContratoPercent,
    saldoLiquidoPendencias,
    pendenciasTrend,
    economiaVsPrevisto,
    caixaReal: report.saldoCaixaReal,
    caixaMedido: report.saldoCaixaMedido,
    statusConsolidado: portfolio.statusConsolidado,
    totalObras: portfolio.totalObras,
    obrasEmLucro: portfolio.obrasEmLucro,
    obrasEmPrejuizo: portfolio.obrasEmPrejuizo,
    obrasEquilibrio,
    estouradosCount,
    atencaoCount,
    noOrcamentoCount,
    lancamentosCount,
    credoresCount: report.bySupplier.length,
    composition: {
      gastoPercent,
      previstoRestante,
      previstoRestantePercent,
      margemLivre,
      margemLivrePercent,
      excessoSobreContrato,
      excessoPercent,
    },
  };
}


