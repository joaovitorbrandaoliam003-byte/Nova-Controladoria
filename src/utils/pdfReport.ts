import {classifyLaborPayment,laborLabels,laborKeys,type LaborKey} from './laborPayments';
import {measuredCash,receiptShare} from './measuredCash';
import {ADVANCE,advanceEntry,isAdvance} from './advances';
import {portfolioFinancialView,type FiscalMeasurement} from './portfolioFinancialView';
import {inFinancialYear, dueDate, cashDate, competenceDate} from './financialYear';
import { formatOverrunPercent, type BudgetOverrunSummary } from './budgetOverruns';
import { compareBudgetNatures, LABOR_COST_CATEGORIES } from '../types/construction';
import { obraFromCash, resolveImportedCostNature, type CashRow } from './cashProjection';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { planningClient } from '../components/ManagementView';
import type {
  CategoryCostSummary,
  CentroCustoSituacao,
  CostTimelinePoint,
  ExpenseReportData,
  ExpenseReportFilter,
  Lancamento,
  MonthlyBillingPoint,
  Obra,
  ResultadoStatus,
} from '../types/construction';
import {
  buildDateFilteredObra,
  buildReconciledMonthlyObra,
  computeReceivedMonthlyBillingSeries,
  normalizeDateRange,
  computeCategoryBreakdown,
  computeExpenseReport,
  computeObraCostTimeline,
  computeObraSummary,
  formatCurrency,
  formatCompactCurrency,
  formatDateBR,
  formatMonthLabel,
  enumerateMonthKeys,
  formatPercent,
  formatQuantity,
  formatSignedCurrency,
} from './finance';

type JsPdfWithAutoTable = jsPDF & {
  lastAutoTable?: {
    finalY?: number;
  };
};

export interface PdfChartTarget {
  element: HTMLElement | null;
  title: string;
  subtitle?: string;
}

export interface CapturedChartImage {
  title: string;
  subtitle?: string;
  dataUrl: string;
  pixelWidth: number;
  pixelHeight: number;
}

export interface ObraPdfKpiBlock {
  label: string;
  value: string;
  detail: string;
  tone: 'neutral' | 'blue' | 'emerald' | 'rose';
}

export interface ObraPdfCostCenterRow {
  code: string;
  name: string;
  category: string;
  previstoFormatted: string;
  realizadoFormatted: string;
  desvioFormatted: string;
  percentualFormatted: string;
  situacaoLabel: string;
  situacao: CentroCustoSituacao;
}

export interface ObraPdfCategoryRow {
  category: string;
  previstoFormatted: string;
  realizadoFormatted: string;
  desvioFormatted: string;
  participacaoFormatted: string;
  previsto: number;
  realizado: number;
}

export interface ObraPdfLedgerRow {
  dateBR: string;
  tipoLabel: string;
  type: 'custo_realizado' | 'custo_previsto' | 'receita';
  ccAndCategory: string;
  description: string;
  supplierAndDoc: string;
  quantityLabel: string;
  status: string;
  previstoFormatted: string;
  realizadoOrReceitaFormatted: string;
}

export interface ObraPdfReportModel {
  filename: string;
  emittedAtLabel: string;
  obraCode: string;
  obraName: string;
  client: string;
  location: string;
  manager: string;
  status: string;
  scheduleLabel: string;
  scope: string;
  primaryCcLabel: string;
  statusResultado: ResultadoStatus;
  kpis: ObraPdfKpiBlock[];
  cashflowStrip: Array<{ label: string; value: string }>;
  costCenters: ObraPdfCostCenterRow[];
  categories: ObraPdfCategoryRow[];
  timeline: CostTimelinePoint[];
  ledgerRows: ObraPdfLedgerRow[];
  totals: {
    receitaContratada: number;
    receitaMedida: number;
    receitaRecebida: number;
    receitaAReceber: number;
    totalPrevisto: number;
    totalRealizado: number;
    totalPago: number;
    totalPendente: number;
    saldoCaixaReal: number;
    resultadoPrevisto: number;
    resultadoRealizado: number;
    desvioOrcamentario: number;
    receitaTotalFormatted: string;
    previstoTotalFormatted: string;
    realizadoTotalFormatted: string;
  };
}

export interface ConsolidatedPdfReportModel {
  filename: string;
  emittedAtLabel: string;
  title: string;
  subtitle: string;
  scopeLabel: string;
  report: ExpenseReportData;
  kpis: ObraPdfKpiBlock[];
  cashflowStrip: Array<{ label: string; value: string }>;
  obraRows: Array<{
    obraLabel: string;
    ccLabel: string;
    contrato: string;
    medido: string;
    previsto: string;
    realizado: string;
    desvio: string;
    resultado: string;
    situacao: string;
    statusResultado: ResultadoStatus;
  }>;
  categoryRows: Array<{
    category: string;
    itens: number;
    previsto: string;
    realizado: string;
    pago: string;
    pendente: string;
    desvio: string;
    part: string;
  }>;
  supplierRows: Array<{
    supplier: string;
    itens: number;
    previsto: string;
    realizado: string;
    pago: string;
    pendente: string;
    part: string;
  }>;
  itemRows: Array<{
    dateBR: string;
    obraCode: string;
    tipo: string;
    category: string;
    description: string;
    supplierAndDoc: string;
    status: string;
    amount: string;
  }>;
}

/**
 * Normalizes Unicode punctuation/math symbols unsupported by jsPDF's WinAnsi Helvetica font.
 */
export function normalizePdfText(text: string | undefined | null): string {
  if (!text) return '';
  return String(text)
    .replace(/\u2212/g, '-') // Unicode minus sign -> ASCII hyphen-minus
    .replace(/\u2013/g, '-') // En dash
    .replace(/\u2014/g, '-') // Em dash
    .replace(/\u2026/g, '...') // Ellipsis
    .replace(/\u2265/g, '>=')
    .replace(/\u2264/g, '<=')
    .replace(/\u00A0/g, ' ') // Non-breaking space
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"');
}

export function sanitizePdfFilename(raw: string, fallback = 'relatorio-obra'): string {
  const normalized = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  const base = normalized || fallback;
  return base.endsWith('.pdf') ? base : `${base}.pdf`;
}

export function formatEmittedAtBR(date: Date = new Date()): string {
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const yyyy = date.getFullYear();
  const hh = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  return `${dd}/${mm}/${yyyy} às ${hh}:${min}`;
}

export function computeFittedImageBox(
  imgWidth: number,
  imgHeight: number,
  maxWidth: number,
  maxHeight: number
): { width: number; height: number } {
  if (imgWidth <= 0 || imgHeight <= 0 || maxWidth <= 0 || maxHeight <= 0) {
    return { width: Math.max(0, maxWidth), height: Math.max(0, maxHeight) };
  }
  const scale = Math.min(maxWidth / imgWidth, maxHeight / imgHeight);
  return {
    width: Math.round(imgWidth * scale * 100) / 100,
    height: Math.round(imgHeight * scale * 100) / 100,
  };
}

function getSituacaoLabel(situacao: CentroCustoSituacao): string {
  if (situacao === 'estourado') return 'Estourado';
  if (situacao === 'atencao') return 'Atenção';
  return 'No Orçamento';
}

function getResultadoLabel(status: ResultadoStatus): string {
  if (status === 'lucro') return 'Positivo';
  if (status === 'prejuizo') return 'Negativo';
  return 'Equilíbrio';
}

export function buildObraPdfReportModel(
  obra: Obra,
  customCategories: string[] = [],
  emittedAt: Date = new Date(),
  cashBasis = false,
  pendingSource: Obra = obra
): ObraPdfReportModel {
  const summary = computeObraSummary(obra);
  const categoriesSummary: CategoryCostSummary[] = computeCategoryBreakdown(
    [obra],
    customCategories
  );
  const timeline = computeObraCostTimeline(obra);

  let receitaRecebida = 0;
  let receitaAReceber = 0;
  let totalPago = 0;
  let totalPendente = 0;

  for (const l of obra.lancamentos) {
    if (l.type === 'receita') {
      if (l.status === 'Pago') receitaRecebida += l.amount;

    } else if (l.type === 'custo_realizado') {
      if (l.status === 'Pago') totalPago += l.amount;

    }
  }

  for (const entry of pendingSource.lancamentos) {
    if (entry.status !== 'Pendente') continue;
    if (entry.type === 'receita') receitaAReceber += entry.amount;
    if (entry.type === 'custo_realizado') totalPendente += entry.amount;
  }
  receitaRecebida = Math.round(receitaRecebida * 100) / 100;
  receitaAReceber = Math.round(receitaAReceber * 100) / 100;
  totalPago = Math.round(totalPago * 100) / 100;
  totalPendente = Math.round(totalPendente * 100) / 100;
  const saldoCaixaReal = Math.round((receitaRecebida - totalPago) * 100) / 100;

  const primaryCc = obra.costCenters[0];
  const primaryCcLabel = primaryCc
    ? `${primaryCc.code} - ${primaryCc.name} (${primaryCc.category})`
    : 'Sem centro de custo vinculado';

  const margemPrevistaPositiva = summary.resultadoPrevisto >= -0.005;
  const gastoOverBudget = summary.totalRealizado > summary.totalPrevisto + 0.005;

  const kpis: ObraPdfKpiBlock[] = [
    {
      label: obra.contractMode === 'variable' ? 'Contrato por medição' : 'Valor Global do Contrato',
      value: obra.contractMode === 'variable' ? 'Sem valor global' : formatCurrency(summary.receitaContratada),
      detail: `${cashBasis ? 'Recebido' : 'Medido'}: ${formatCurrency(summary.receitaMedida)}${obra.contractMode === 'variable' ? '' : ' (' + formatPercent(summary.percentualMedido) + ')'}`,
      tone: 'neutral',
    },
    {
      label: 'Valor Previsto',
      value: formatCurrency(summary.totalPrevisto),
      detail: obra.contractMode === 'variable' ? 'Margem final prevista indisponível' : `Margem prev.: ${formatSignedCurrency(summary.resultadoPrevisto)} (${formatPercent(summary.margemPrevistaPercent)})`,
      tone: margemPrevistaPositiva ? 'blue' : 'rose',
    },
    {
      label: 'Desembolsos',
      value: formatCurrency(summary.totalRealizado),
      detail: `Saldo prev.: ${formatSignedCurrency(summary.desvioOrcamentario)} (${formatPercent(summary.percentualOrcamentoConsumido)} exec.)`,
      tone: gastoOverBudget ? 'rose' : 'neutral',
    },
    {
      label: cashBasis ? 'Resultado financeiro' : `Apuração (${obra.contractMode === 'variable' ? 'Medido' : 'Contrato'} - Desembolsos) · ${getResultadoLabel(summary.statusResultado)}`,
      value: formatSignedCurrency(cashBasis ? saldoCaixaReal : summary.resultadoRealizado),
      detail: cashBasis
        ? `Margem de caixa: ${receitaRecebida > 0 ? formatPercent(saldoCaixaReal / receitaRecebida * 100) : '—'}`
        : `Margem real: ${formatPercent(summary.margemRealizadaPercent)} · Caixa: ${formatSignedCurrency(saldoCaixaReal)}`,
      tone: (cashBasis ? saldoCaixaReal : summary.resultadoRealizado) > 0 ? 'emerald' : (cashBasis ? saldoCaixaReal : summary.resultadoRealizado) < 0 ? 'rose' : 'neutral',
    },
  ];

  const cashflowStrip = [
    { label: 'Recebimentos', value: formatCurrency(receitaRecebida) },
    { label: 'A receber', value: formatCurrency(receitaAReceber) },
    { label: 'Desembolsos realizados', value: formatCurrency(totalPago) },
    { label: 'A desembolsar', value: formatCurrency(totalPendente) },
    { label: 'Caixa Real (Rec. - Pago)', value: formatSignedCurrency(saldoCaixaReal) },
  ];

  const costCenters: ObraPdfCostCenterRow[] = summary.centrosCusto.map((cc) => ({
    code: cc.code,
    name: cc.name,
    category: cc.category,
    previstoFormatted: formatCurrency(cc.previsto),
    realizadoFormatted: formatCurrency(cc.realizado),
    desvioFormatted: formatSignedCurrency(cc.desvio),
    percentualFormatted: formatPercent(cc.percentualExecutado),
    situacaoLabel: getSituacaoLabel(cc.situacao),
    situacao: cc.situacao,
  }));

  const activeCategories = categoriesSummary.filter(
    (c) => c.previsto > 0 || c.realizado > 0
  );
  const categoriesForReport =
    activeCategories.length > 0 ? activeCategories : categoriesSummary;

  const categories: ObraPdfCategoryRow[] = categoriesForReport.map((cat) => {
    const share =
      summary.totalRealizado > 0
        ? (cat.realizado / summary.totalRealizado) * 100
        : summary.totalPrevisto > 0
        ? (cat.previsto / summary.totalPrevisto) * 100
        : 0;
    return {
      category: cat.category,
      previstoFormatted: formatCurrency(cat.previsto),
      realizadoFormatted: formatCurrency(cat.realizado),
      desvioFormatted: formatSignedCurrency(cat.desvio),
      participacaoFormatted: formatPercent(share),
      previsto: cat.previsto,
      realizado: cat.realizado,
    };
  });

  const ccMap = new Map(obra.costCenters.map((cc) => [cc.id, cc]));
  const sortedEntries = [...obra.lancamentos].sort((a, b) =>
    b.date.localeCompare(a.date)
  );

  let ledgerReceitaTotal = 0;
  for (const entry of sortedEntries) {
    if (entry.type === 'receita') ledgerReceitaTotal += entry.amount;
  }

  const ledgerRows: ObraPdfLedgerRow[] = sortedEntries.map((entry) => {
    const cc = entry.costCenterId ? ccMap.get(entry.costCenterId) : undefined;
    const tipoLabel =
      entry.type === 'custo_previsto'
        ? 'Valor Previsto'
        : entry.type === 'custo_realizado'
        ? 'Desembolsos'
        : 'Recebimento';
    const ccAndCategory = cc
      ? `${cc.code} · ${entry.costCategory || cc.category}`
      : 'Recebimentos da obra';

    const quantityLabel =
      entry.type !== 'receita' && entry.quantity !== undefined
        ? `${formatQuantity(entry.quantity)} ${entry.unit || 'un'}`
        : entry.type !== 'receita' && entry.unit
        ? entry.unit
        : '-';

    const supplierParts = [entry.supplierOrClient, entry.documentNumber]
      .map((s) => s?.trim())
      .filter(Boolean);

    return {
      dateBR: formatDateBR(entry.date),
      tipoLabel,
      type: entry.type,
      ccAndCategory,
      description: entry.description,
      supplierAndDoc: supplierParts.join(' · ') || '-',
      quantityLabel,
      status: entry.type === 'custo_previsto' ? 'Previsto' : entry.status,
      previstoFormatted:
        entry.type === 'custo_previsto' ? formatCurrency(entry.amount) : '-',
      realizadoOrReceitaFormatted:
        entry.type === 'custo_previsto'
          ? '-'
          : entry.type === 'receita'
          ? `+${formatCurrency(entry.amount)}`
          : `-${formatCurrency(entry.amount)}`,
    };
  });

  return {
    filename: sanitizePdfFilename(`${obra.code}-relatorio-executivo`, 'relatorio-obra'),
    emittedAtLabel: formatEmittedAtBR(emittedAt),
    obraCode: obra.code,
    obraName: obra.name,
    client: obra.client || 'Não informado',
    location: obra.location || 'Não informado',
    manager: obra.manager || 'Não informado',
    status: obra.status,
    scheduleLabel: `${formatDateBR(obra.startDate)} a ${formatDateBR(obra.endDate)}`,
    scope: obra.scope?.trim() || '',
    primaryCcLabel,
    statusResultado: summary.statusResultado,
    kpis,
    cashflowStrip,
    costCenters,
    categories,
    timeline,
    ledgerRows,
    totals: {
      receitaContratada: summary.receitaContratada,
      receitaMedida: summary.receitaMedida,
      receitaRecebida,
      receitaAReceber,
      totalPrevisto: summary.totalPrevisto,
      totalRealizado: summary.totalRealizado,
      totalPago,
      totalPendente,
      saldoCaixaReal,
      resultadoPrevisto: summary.resultadoPrevisto,
      resultadoRealizado: summary.resultadoRealizado,
      desvioOrcamentario: summary.desvioOrcamentario,
      receitaTotalFormatted: `+${formatCurrency(Math.round(ledgerReceitaTotal * 100) / 100)}`,
      previstoTotalFormatted: formatCurrency(summary.totalPrevisto),
      realizadoTotalFormatted: `-${formatCurrency(summary.totalRealizado)}`,
    },
  };
}

export function buildConsolidatedPdfReportModel(
  obras: Obra[],
  filter: ExpenseReportFilter = {},
  _customCategories: string[] = [],
  scopeLabel?: string,
  emittedAt: Date = new Date()
): ConsolidatedPdfReportModel {
  const report = computeExpenseReport(obras, filter);
  const singleObra =
    filter.obraId && filter.obraId !== 'todas'
      ? obras.find((o) => o.id === filter.obraId)
      : obras.length === 1
      ? obras[0]
      : undefined;

  const cashBasis = (singleObra ? [singleObra] : obras).every(o => o.financialBasis === 'cash');
  const filenameBase = singleObra
    ? `${singleObra.code}-relatorio-gerencial`
    : 'relatorio-consolidado-obras';

  const resolvedScopeLabel =
    scopeLabel ||
    (singleObra
      ? `${singleObra.code} - ${singleObra.name} (${singleObra.client})`
      : `${report.totalObras} ${report.totalObras === 1 ? 'obra' : 'obras'} no escopo consolidado`);

  const hasBudget=report.previstoTotal>0;
  const hasUnbudgeted=report.byObra.some(row=>row.previstoTotal<=0);
  const onlyVariable=report.hasVariableContracts && report.byObra.every(row=>row.variableContract);
  const variableMeasured=report.byObra.filter(row=>row.variableContract).reduce((sum,row)=>sum+row.receitaMedida,0);
  const kpis: ObraPdfKpiBlock[] = [
    {
      label: onlyVariable?'Medições acumuladas':report.hasVariableContracts?'Contratos fixos (valor global)':'Valor Global do Contrato',
      value: formatCurrency(onlyVariable?report.receitaMedidaTotal:report.receitaContratadaTotal),
      detail: report.hasVariableContracts&&!onlyVariable?`Medições variáveis: ${formatCurrency(variableMeasured)}`:cashBasis?`Recebimentos: ${formatCurrency(report.receitaRecebidaTotal)}`:`Medido: ${formatCurrency(report.receitaMedidaTotal)}`,
      tone: 'neutral',
    },
    {
      label: 'Valor Previsto',
      value: hasBudget?formatCurrency(report.previstoTotal):'Não aplicável',
      detail: !hasBudget?'Sem orçamento cadastrado':report.hasVariableContracts ? 'Margem final prevista indisponível' : `Margem prev.: ${formatSignedCurrency(report.resultadoPrevistoTotal)}`,
      tone: report.resultadoPrevistoTotal >= -0.005 ? 'blue' : 'rose',
    },
    {
      label: 'Desembolsos',
      value: formatCurrency(report.realizadoTotal),
      detail: hasBudget?`Saldo das obras orçadas: ${formatSignedCurrency(report.desvioTotal)} (${formatPercent(report.percentualExecutado)})`:'Sem comparação orçamentária',
      tone: report.desvioTotal < -0.005 ? 'rose' : 'neutral',
    },
    {
      label: cashBasis ? 'Resultado financeiro' : `Apuração (${report.hasVariableContracts ? 'Receita-base' : 'Contrato'} - Desembolsos) · ${getResultadoLabel(report.statusResultadoTotal)}`,
      value: formatSignedCurrency(report.resultadoRealizadoTotal),
      detail: `${cashBasis ? 'Margem sobre recebimentos' : 'Margem real'}: ${formatPercent(report.margemRealizadaPercent)}`,
      tone:
        report.statusResultadoTotal === 'lucro'
          ? 'emerald'
          : report.statusResultadoTotal === 'prejuizo'
          ? 'rose'
          : 'neutral',
    },
  ];

  const cashflowStrip = [
    { label: 'Recebimentos', value: formatCurrency(report.receitaRecebidaTotal) },
    { label: 'A receber', value: formatCurrency(report.receitaAReceberTotal) },
    { label: 'Desembolsos realizados', value: formatCurrency(report.pagoTotal) },
    { label: 'A desembolsar', value: formatCurrency(report.pendenteTotal) },
    { label: 'Saldo de caixa', value: formatSignedCurrency(report.saldoCaixaReal) },
  ];

  return {
    filename: sanitizePdfFilename(filenameBase, 'relatorio-consolidado'),
    emittedAtLabel: formatEmittedAtBR(emittedAt),
    title: singleObra
      ? `Relatório Gerencial: ${singleObra.code} - ${singleObra.name}`
      : 'Relatório Executivo Consolidado de Obras',
    subtitle: 'Recebimentos, desembolsos e resultado financeiro',
    scopeLabel: resolvedScopeLabel,
    report,
    kpis,
    cashflowStrip,
    obraRows: report.byObra.map((row) => ({
      obraLabel: `${row.obraCode} - ${row.obraName}`,
      ccLabel: `${row.ccCode} · ${row.ccName}`,
      contrato: row.variableContract ? 'Por medição' : formatCurrency(row.receitaContratada),
      medido: formatCurrency(row.receitaMedida),
      previsto: row.previstoTotal>0?formatCurrency(row.previstoTotal):'—',
      realizado: formatCurrency(row.realizadoTotal),
      desvio: row.previstoTotal>0?formatSignedCurrency(row.desvio):'—',
      resultado: formatSignedCurrency(row.resultadoRealizado),
      situacao: row.previstoTotal>0?getSituacaoLabel(row.situacao):'Sem orçamento',
      statusResultado: row.statusResultado,
    })),
    categoryRows: report.byCategory
      .filter((c) => c.previsto > 0 || c.realizado > 0 || c.itensCount > 0)
      .map((c) => ({
        category: c.category,
        itens: c.itensCount,
        previsto: formatCurrency(c.previsto),
        realizado: formatCurrency(c.realizado),
        pago: formatCurrency(c.pago),
        pendente: formatCurrency(c.pendente),
        desvio: !hasUnbudgeted&&c.previsto > 0 ? formatSignedCurrency(c.desvio) : '-',
        part: formatPercent(c.participacaoRealizadoPercent),
      })),
    supplierRows: report.bySupplier.slice(0, 25).map((s) => ({
      supplier: s.supplier,
      itens: s.itensCount,
      previsto: formatCurrency(s.previstoTotal),
      realizado: formatCurrency(s.realizadoTotal),
      pago: formatCurrency(s.pagoTotal),
      pendente: formatCurrency(s.pendenteTotal),
      part: formatPercent(s.participacaoRealizadoPercent),
    })),
    itemRows: report.items.map((item) => ({
      dateBR: formatDateBR(item.date),
      obraCode: item.obraCode,
      tipo: item.type === 'custo_previsto' ? 'Previsto' : 'Desembolsos',
      category: item.category,
      description: item.description,
      supplierAndDoc:
        [item.supplierOrClient, item.documentNumber].filter(Boolean).join(' · ') || '-',
      status: item.type === 'custo_previsto' ? 'Previsto' : item.status,
      amount: formatCurrency(item.amount),
    })),
  };
}

function inlineSvgStylesForExport(originalRoot: SVGSVGElement, cloneRoot: SVGSVGElement): void {
  const originalNodes = originalRoot.querySelectorAll('*');
  const clonedNodes = cloneRoot.querySelectorAll('*');
  const count = Math.min(originalNodes.length, clonedNodes.length);

  for (let i = 0; i < count; i++) {
    const origEl = originalNodes[i];
    const cloneEl = clonedNodes[i] as SVGElement;
    if (!origEl || !cloneEl) continue;

    const tag = origEl.tagName.toLowerCase();
    const computed = window.getComputedStyle(origEl);

    if (tag === 'text' || tag === 'tspan') {
      const fontFamily = computed.fontFamily || 'DM Sans, system-ui, sans-serif';
      const fontSize = computed.fontSize || '11px';
      const fontWeight = computed.fontWeight || '400';
      const fill = computed.fill && computed.fill !== 'none' ? computed.fill : '#334155';
      cloneEl.style.fontFamily = fontFamily.includes('JetBrains')
        ? 'JetBrains Mono, ui-monospace, monospace'
        : 'DM Sans, system-ui, -apple-system, sans-serif';
      cloneEl.style.fontSize = fontSize;
      cloneEl.style.fontWeight = fontWeight;
      if (!cloneEl.getAttribute('fill')) {
        cloneEl.setAttribute('fill', fill);
      }
    } else if (
      tag === 'path' ||
      tag === 'line' ||
      tag === 'rect' ||
      tag === 'circle' ||
      tag === 'polygon' ||
      tag === 'polyline'
    ) {
      if (!cloneEl.getAttribute('fill') && computed.fill) {
        cloneEl.setAttribute('fill', computed.fill);
      }
      if (!cloneEl.getAttribute('stroke') && computed.stroke && computed.stroke !== 'none') {
        cloneEl.setAttribute('stroke', computed.stroke);
      }
      if (
        !cloneEl.getAttribute('stroke-width') &&
        computed.strokeWidth &&
        computed.strokeWidth !== '0px'
      ) {
        cloneEl.setAttribute('stroke-width', computed.strokeWidth);
      }
      if (
        !cloneEl.getAttribute('stroke-dasharray') &&
        computed.strokeDasharray &&
        computed.strokeDasharray !== 'none'
      ) {
        cloneEl.setAttribute('stroke-dasharray', computed.strokeDasharray);
      }
      if (!cloneEl.getAttribute('opacity') && computed.opacity && computed.opacity !== '1') {
        cloneEl.setAttribute('opacity', computed.opacity);
      }
    }
  }
}

async function svgElementToPng(
  svg: SVGSVGElement,
  scale = 2.5
): Promise<{ dataUrl: string; width: number; height: number } | null> {
  if (typeof window === 'undefined' || typeof document === 'undefined') return null;

  const rect = svg.getBoundingClientRect();
  const attrW = Number(svg.getAttribute('width'));
  const attrH = Number(svg.getAttribute('height'));
  const viewBox = svg.viewBox?.baseVal;

  const width = Math.round(
    rect.width > 0 ? rect.width : attrW > 0 ? attrW : viewBox?.width || 0
  );
  const height = Math.round(
    rect.height > 0 ? rect.height : attrH > 0 ? attrH : viewBox?.height || 0
  );

  if (width < 40 || height < 40) return null;

  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('xmlns:xlink', 'http://www.w3.org/1999/xlink');
  clone.setAttribute('width', String(width));
  clone.setAttribute('height', String(height));
  if (!clone.getAttribute('viewBox')) {
    clone.setAttribute('viewBox', `0 0 ${width} ${height}`);
  }
  clone.style.backgroundColor = '#ffffff';
  clone.style.overflow = 'visible';

  inlineSvgStylesForExport(svg, clone);

  // Add explicit white backdrop inside SVG
  const bgRect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
  bgRect.setAttribute('x', '0');
  bgRect.setAttribute('y', '0');
  bgRect.setAttribute('width', '100%');
  bgRect.setAttribute('height', '100%');
  bgRect.setAttribute('fill', '#ffffff');
  clone.insertBefore(bgRect, clone.firstChild);

  const serializer = new XMLSerializer();
  const svgString = serializer.serializeToString(clone);
  const svgBlob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
  const blobUrl = URL.createObjectURL(svgBlob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = (err) => reject(err);
      image.src = blobUrl;
    });

    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);

    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.scale(scale, scale);
    ctx.drawImage(img, 0, 0, width, height);

    return {
      dataUrl: canvas.toDataURL('image/png', 0.96),
      width,
      height,
    };
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(blobUrl);
  }
}

function findChartSvgsInContainer(container: HTMLElement): Array<{
  svg: SVGSVGElement;
  localTitle?: string;
  localSubtitle?: string;
}> {
  // 1. Prefer Recharts chart surfaces (e.g. LineChart, BarChart)
  const rechartsSvgs = Array.from(
    container.querySelectorAll<SVGSVGElement>('svg.recharts-surface')
  ).filter((svg) => {
    const r = svg.getBoundingClientRect();
    return r.width >= 60 && r.height >= 60;
  });

  if (rechartsSvgs.length > 0) {
    return rechartsSvgs.map((svg) => {
      const localCard = svg.closest('[class*="p-6"]') || svg.parentElement?.parentElement;
      const heading = localCard?.querySelector('h3')?.textContent?.trim();
      const sub = localCard?.querySelector('p')?.textContent?.trim();
      return {
        svg,
        localTitle: heading || undefined,
        localSubtitle: sub || undefined,
      };
    });
  }

  // 2. Fallback to InteractiveCharts / CostEvolutionChart accessible SVGs
  const customChartSvgs = Array.from(
    container.querySelectorAll<SVGSVGElement>('svg[role="img"]')
  ).filter((svg) => {
    if (svg.classList.contains('lucide')) return false;
    const r = svg.getBoundingClientRect();
    return r.width >= 60 && r.height >= 60;
  });

  return customChartSvgs.map((svg) => ({ svg }));
}

export async function captureChartImages(
  targets: PdfChartTarget[]
): Promise<CapturedChartImage[]> {
  const captured: CapturedChartImage[] = [];

  for (const target of targets) {
    if (!target.element) continue;
    const found = findChartSvgsInContainer(target.element);
    for (const item of found) {
      const png = await svgElementToPng(item.svg, 2.5);
      if (!png) continue;
      captured.push({
        title: item.localTitle ? `${target.title} — ${item.localTitle}` : target.title,
        subtitle: item.localSubtitle || target.subtitle,
        dataUrl: png.dataUrl,
        pixelWidth: png.width,
        pixelHeight: png.height,
      });
    }
  }

  return captured;
}

// ---------- PDF Drawing Primitives ----------

const PAGE_W = 210;
const PAGE_H = 297;
const MARGIN_X = 14;
const CONTENT_W = PAGE_W - MARGIN_X * 2;
const FOOTER_SAFE_Y = PAGE_H - 16;

const PALETTE = {
  navy: [15, 23, 42] as [number, number, number], // slate-900/950
  blue: [29, 78, 216] as [number, number, number], // blue-700
  emerald: [5, 150, 105] as [number, number, number], // emerald-600
  emeraldBg: [236, 253, 245] as [number, number, number],
  rose: [190, 18, 60] as [number, number, number], // rose-700
  roseBg: [255, 241, 242] as [number, number, number],
  slate700: [51, 65, 85] as [number, number, number],
  slate500: [100, 116, 139] as [number, number, number],
  slate200: [226, 232, 240] as [number, number, number],
  slate50: [248, 250, 252] as [number, number, number],
  white: [255, 255, 255] as [number, number, number],
};

function ensureSpace(doc: jsPDF, currentY: number, neededHeight: number): number {
  if (currentY + neededHeight > FOOTER_SAFE_Y) {
    doc.addPage();
    return 18;
  }
  return currentY;
}

function drawSectionHeading(
  doc: jsPDF,
  y: number,
  title: string,
  subtitle?: string
): number {
  const needed = subtitle ? 15 : 10;
  let nextY = ensureSpace(doc, y, needed + 14);

  doc.setDrawColor(...PALETTE.blue);
  doc.setFillColor(...PALETTE.blue);
  doc.rect(MARGIN_X, nextY, 2.2, 5.2, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...PALETTE.navy);
  doc.text(normalizePdfText(title), MARGIN_X + 4.5, nextY + 4);
  nextY += 6.2;

  if (subtitle) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(...PALETTE.slate500);
    doc.text(normalizePdfText(subtitle), MARGIN_X + 4.5, nextY + 2.5);
    nextY += 5.2;
  }

  return nextY + 2;
}

function drawExecutiveHeaderBanner(
  doc: jsPDF,
  params: {
    eyebrow: string;
    title: string;
    subtitle: string;
    badge: string;
    emittedAtLabel: string;
  }
): number {
  // Architectural Slate-950 top band
  doc.setFillColor(...PALETTE.navy);
  doc.rect(0, 0, PAGE_W, 34, 'F');

  // Crisp blue bottom hairline accent
  doc.setFillColor(...PALETTE.blue);
  doc.rect(0, 34, PAGE_W, 1.4, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(147, 197, 253); // blue-300
  doc.text(normalizePdfText(params.eyebrow.toUpperCase()), MARGIN_X, 10.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(...PALETTE.white);
  const titleText = normalizePdfText(params.title);
  const titleWidth = CONTENT_W - 48;
  while (doc.getTextWidth(titleText) > titleWidth && doc.getFontSize() > 10) {
    doc.setFontSize(doc.getFontSize() - 0.5);
  }
  const titleLines = doc.splitTextToSize(titleText, titleWidth);
  doc.text(titleLines.slice(0, 2), MARGIN_X, titleLines.length > 1 ? 16.5 : 18.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(203, 213, 225); // slate-300
  const subLines = doc.splitTextToSize(
    normalizePdfText(params.subtitle),
    CONTENT_W - 48
  );
  doc.text(subLines.slice(0, 2), MARGIN_X, 24.8);

  // Right-side status & date
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...PALETTE.white);
  doc.text(normalizePdfText(params.badge), PAGE_W - MARGIN_X, 17, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(148, 163, 184);
  doc.text(
    normalizePdfText(`Emitido em ${params.emittedAtLabel}`),
    PAGE_W - MARGIN_X,
    23.5,
    { align: 'right' }
  );

  return 41;
}

function drawKpiGrid(doc: jsPDF, startY: number, kpis: ObraPdfKpiBlock[]): number {
  const gap = 4;
  const cardW = (CONTENT_W - gap) / 2;
  const cardH = 19.5;
  const height = Math.ceil(kpis.length / 2) * (cardH + gap);
  const y = ensureSpace(doc, startY, height);

  kpis.forEach((kpi, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const x = MARGIN_X + col * (cardW + gap);
    const cardY = y + row * (cardH + gap);

    const fill =
      kpi.tone === 'emerald'
        ? PALETTE.emeraldBg
        : kpi.tone === 'rose'
        ? PALETTE.roseBg
        : PALETTE.white;

    const border =
      kpi.tone === 'emerald'
        ? ([167, 243, 208] as [number, number, number])
        : kpi.tone === 'rose'
        ? ([254, 205, 211] as [number, number, number])
        : PALETTE.slate200;

    doc.setFillColor(...fill);
    doc.setDrawColor(...border);
    doc.setLineWidth(0.35);
    doc.roundedRect(x, cardY, cardW, cardH, 2, 2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.6);
    doc.setTextColor(...PALETTE.slate500);
    doc.text(normalizePdfText(kpi.label), x + 3.5, cardY + 5.2);

    const valueColor =
      kpi.tone === 'blue'
        ? PALETTE.blue
        : kpi.tone === 'emerald'
        ? PALETTE.emerald
        : kpi.tone === 'rose'
        ? PALETTE.rose
        : PALETTE.navy;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12.2);
    doc.setTextColor(...valueColor);
    doc.text(normalizePdfText(kpi.value), x + 3.5, cardY + 11.8);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(...PALETTE.slate700);
    const detailLines = doc.splitTextToSize(normalizePdfText(kpi.detail), cardW - 7);
    doc.text(detailLines[0] || '', x + 3.5, cardY + 16.6);
  });

  return y + height;
}

function drawCashflowStrip(
  doc: jsPDF,
  startY: number,
  items: Array<{ label: string; value: string }>
): number {
  const y = ensureSpace(doc, startY, 16);
  const stripH = 12.5;
  const colW = CONTENT_W / items.length;

  doc.setFillColor(...PALETTE.slate50);
  doc.setDrawColor(...PALETTE.slate200);
  doc.setLineWidth(0.3);
  doc.roundedRect(MARGIN_X, y, CONTENT_W, stripH, 1.8, 1.8, 'FD');

  items.forEach((item, idx) => {
    const x = MARGIN_X + idx * colW;
    if (idx > 0) {
      doc.setDrawColor(...PALETTE.slate200);
      doc.line(x, y + 2, x, y + stripH - 2);
    }
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(...PALETTE.slate500);
    doc.text(normalizePdfText(item.label), x + 2.8, y + 4.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(...PALETTE.navy);
    doc.text(normalizePdfText(item.value), x + 2.8, y + 9.6);
  });

  return y + stripH + 6;
}

function drawChartCards(
  doc: jsPDF,
  startY: number,
  charts: CapturedChartImage[],
  sectionTitle: string,
  sectionSubtitle: string
): number {
  if (charts.length === 0) return startY;

  let y = drawSectionHeading(doc, startY, sectionTitle, sectionSubtitle);

  for (const chart of charts) {
    const maxImgW = CONTENT_W - 8;
    const isSquareOrTall =
      chart.pixelWidth > 0 && chart.pixelHeight / chart.pixelWidth >= 0.85;
    const maxImgH = isSquareOrTall ? 54 : 76;
    const fitted = computeFittedImageBox(
      chart.pixelWidth,
      chart.pixelHeight,
      maxImgW,
      maxImgH
    );
    const headerH = chart.subtitle ? 12.5 : 8.5;
    const totalBoxH = headerH + fitted.height + 6;

    y = ensureSpace(doc, y, totalBoxH + 3);

    doc.setFillColor(...PALETTE.white);
    doc.setDrawColor(...PALETTE.slate200);
    doc.setLineWidth(0.35);
    doc.roundedRect(MARGIN_X, y, CONTENT_W, totalBoxH, 2, 2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(...PALETTE.navy);
    doc.text(normalizePdfText(chart.title), MARGIN_X + 4, y + 5.5);

    if (chart.subtitle) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.4);
      doc.setTextColor(...PALETTE.slate500);
      const subLine = doc.splitTextToSize(
        normalizePdfText(chart.subtitle),
        CONTENT_W - 8
      )[0];
      doc.text(subLine || '', MARGIN_X + 4, y + 9.8);
    }

    const imgX = MARGIN_X + (CONTENT_W - fitted.width) / 2;
    const imgY = y + headerH + 1;
    doc.addImage(chart.dataUrl, 'PNG', imgX, imgY, fitted.width, fitted.height, undefined, 'FAST');

    y += totalBoxH + 5;
  }

  return y;
}

function applyPageFooters(doc: jsPDF, leftLabel: string): void {
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    const PAGE_W = doc.internal.pageSize.getWidth(), PAGE_H = doc.internal.pageSize.getHeight();
    doc.setDrawColor(...PALETTE.slate200);
    doc.setLineWidth(0.25);
    doc.line(MARGIN_X, PAGE_H - 12, PAGE_W - MARGIN_X, PAGE_H - 12);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.4);
    doc.setTextColor(...PALETTE.slate500);
    doc.text(normalizePdfText(leftLabel), MARGIN_X, PAGE_H - 7.5);
    doc.text(`Página ${i} de ${totalPages}`, PAGE_W - MARGIN_X, PAGE_H - 7.5, {
      align: 'right',
    });
  }
}

function getFinalY(doc: JsPdfWithAutoTable, fallbackY: number): number {
  return doc.lastAutoTable?.finalY ?? fallbackY;
}

/**
 * Generates and downloads a polished A4 executive PDF report for an Obra dashboard,
 * embedding rendered Recharts and interactive chart images alongside KPIs and tables.
 */
type VisibleBudget = { layout?: 'dashboard'; rows: string[][]; subtotal: string[]; overruns?: BudgetOverrunSummary };
interface ObraReportOptions {
  visibleBudget?: VisibleBudget;
  visibleMonthly?: MonthlyBillingPoint[];
  obra: Obra;
  expectedImportedCount?: number;
  financialYear?: string;
  customCategories?: string[];
  dateFrom?: string;
  dateTo?: string;
}

async function loadObraReport({ obra: full, ...params }: ObraReportOptions) {
  const db = await planningClient();
  const imported: CashRow[] = [];
  let expectedRows: number | null = null;
  for (let offset = 0; ; offset += 500) {
    const result = await db.from('obra_movimentacoes_financeiras').select('*', { count: offset === 0 ? 'exact' : undefined })
      .eq('obra_id', full.id).order('id').range(offset, offset + 499);
    if (result.error) throw new Error('Não foi possível carregar os lançamentos financeiros para o relatório: ' + result.error.message);
    if (offset === 0) expectedRows = result.count;
    imported.push(...result.data);
    if (result.data.length < 500) break;
  }
  if ((expectedRows !== null && imported.length !== expectedRows) || imported.length < (params.expectedImportedCount ?? 0)) {
    throw new Error('A leitura dos movimentos financeiros ficou incompleta. Atualize a obra antes de exportar novamente.');
  }
  if (!imported.length) {
    const [{data: owner, error: ownerError}, {data: auth, error: authError}] = await Promise.all([
      db.from('obras').select('user_id').eq('id', full.id).maybeSingle(),
      db.auth.getUser(),
    ]);
    if (ownerError || authError || !owner || !auth.user || owner.user_id !== auth.user.id) {
      throw new Error('Esta sessão não conseguiu confirmar acesso aos movimentos financeiros da obra. Use a conta proprietária para exportar o relatório completo.');
    }
  }
  if(params.financialYear!==undefined){
    const fiscal: FiscalMeasurement[]=[];
    for(let offset=0;;offset+=500){
      const result=await db.from('obra_medicoes_fiscais').select('obra_id,nf,valor_liquido,competencia,emissao,vencimento').eq('obra_id',full.id).order('nf').range(offset,offset+499);
      if(result.error)throw new Error('Não foi possível carregar as medições fiscais: '+result.error.message);
      fiscal.push(...result.data);if(result.data.length<500)break;
    }
    return prepareObraReport(full, imported, params.customCategories, params.dateFrom, params.dateTo, params.financialYear, fiscal);
  }
  return prepareObraReport(full, imported, params.customCategories, params.dateFrom, params.dateTo);
}

export function prepareObraReport(
  obra: Obra,
  imported: CashRow[],
  customCategories: string[] = [],
  dateFrom = '',
  dateTo = '',
  financialYear?: string,
  fiscal: FiscalMeasurement[] = []
) {
  const range = normalizeDateRange(dateFrom, dateTo);
  const inPeriod = (date: string) => (!range.from || date >= range.from) && (!range.to || date <= range.to);
  if(financialYear!==undefined){
    const projected=portfolioFinancialView(obra,imported,fiscal,true,financialYear);
    const cashObra=buildDateFilteredObra(projected,dateFrom,dateTo);
    const annual=portfolioFinancialView(obra,imported,fiscal,true);
    const actuals=new Map(cashObra.lancamentos.filter(e=>e.type==='receita').map(e=>[e.id,e.amount]));
    const billed=new Set((cashObra.reportingMeasurements||[]).map(e=>e.id));
    const open=new Map((cashObra.reportingPendingReceipts||[]).map(e=>[e.id,e.receivableAmount||0]));
    const originals=annual.reportingMeasurements||[];
    const billedIds=new Set(originals.map(e=>e.id));
    const receiptsOnly=cashObra.lancamentos.filter(e=>actuals.has(e.id)&&!billedIds.has(e.id));
    const measurements=[...originals,...receiptsOnly].filter(e=>actuals.has(e.id)||billed.has(e.id)||open.has(e.id)).map(e=>({
      date:e.date,description:e.description,document:e.documentNumber,status:advanceEntry(e)?ADVANCE:e.status==='Pago'?'Já paga':e.status==='Pendente'?'Em aberto':'Prevista',
      measured:billed.has(e.id)?e.amount:null,received:actuals.get(e.id)||0,due:e.receivableDate||e.dueDate||null,netPending:open.get(e.id)||0,
    }));
    const totals=computeObraSummary(cashObra);
    const periodRows=imported.filter(row=>inFinancialYear(row.data_baixa,financialYear)&&inPeriod(row.data_baixa));
    const settledIds=new Set(cashObra.lancamentos.map(e=>e.id));
    const pendingIds=new Set([...(cashObra.reportingPendingReceipts||[]),...(cashObra.reportingPendingCosts||[])].map(e=>e.id));
    return {
      obra:cashObra, categories:computeCategoryBreakdown([cashObra],customCategories).filter(r=>r.previsto||r.realizado),
      measurements,settledIds,range,reconciledEntries:cashObra.lancamentos,
      baseBudget:computeCategoryBreakdown([{...cashObra,approvedBudget:undefined}],customCategories).filter(r=>r.previsto||r.realizado),
      periodCosts:cashObra.lancamentos.filter(e=>e.type==='custo_realizado'),
      received:cashObra.lancamentos.filter(e=>e.type==='receita').reduce((n,e)=>n+Math.round(e.amount*100),0)/100,
      budget:totals.totalPrevisto,paid:totals.totalRealizado,
      period:(financialYear==='all'?'Todos os anos':'Exercício '+financialYear)+(range.isActive?' · '+(range.from||'Início')+' a '+(range.to||'Fim'):''),
      imported:periodRows.sort((a,b)=>a.data_baixa.localeCompare(b.data_baixa)||a.linha_origem-b.linha_origem),
      manual:obra.lancamentos.filter(e=>settledIds.has(e.id)||billed.has(e.id)||pendingIds.has(e.id)),
      cashReport:true as const,annualYear:financialYear
    };
  }
  const projected = obraFromCash(obra, imported);
  const filtered = buildDateFilteredObra(projected, dateFrom, dateTo);
  const cashObra = {
    ...filtered,
    approvedBudget: obra.approvedBudget,
    lancamentos: [
      ...projected.lancamentos.filter(entry => entry.type === 'custo_previsto'),
      ...filtered.lancamentos.filter(entry => entry.type !== 'custo_previsto'),
    ],
  };
  const totals = computeObraSummary(cashObra);
  const categories = computeCategoryBreakdown([cashObra], customCategories)
    .filter(row => row.previsto !== 0 || row.realizado !== 0);
  const settledIds = new Set(projected.lancamentos.map(entry => entry.id));
  const measurements = obra.lancamentos.filter(entry => entry.type === 'receita' && inPeriod(entry.date)
    && (entry.status !== 'Pago' || settledIds.has(entry.id))).map(entry => ({
    date: entry.date,
    description: entry.description,
    document: entry.documentNumber,
    status: advanceEntry(entry) ? ADVANCE : entry.status === 'Pago' ? 'Já paga' : entry.status === 'Pendente' ? 'Em aberto' : 'Prevista',
    measured: entry.amount as number | null,
    received: entry.receivedAmount ?? (entry.status === 'Pago' ? entry.amount : 0),
    due: null as string | null,
  }));
  const periodRows = imported.filter(row => inPeriod(row.data_baixa));
  for (const row of periodRows) {
    const received = Number(row.credito);
    if (!received && row.valor_medicao == null) continue;
    const measured = row.valor_medicao == null ? null : Number(row.valor_medicao);
    measurements.push({
      date: row.data_baixa,
      description: row.plano_financeiro,
      document: row.documento,
      status: isAdvance(row) ? ADVANCE : received ? 'Já paga' : 'Em aberto',
      measured,
      received,
      due: row.vencimento,
    });
  }
  const cashTotal = (type: 'receita' | 'custo_realizado') => cashObra.lancamentos.reduce((sum, entry) =>
    sum + (entry.type === type ? Math.round(entry.amount * 100) : 0), 0) / 100;
  return {
    obra, categories, measurements, settledIds, range,
    reconciledEntries: projected.lancamentos,
    baseBudget: computeCategoryBreakdown([{ ...obra, approvedBudget: undefined }], customCategories).filter(r => r.previsto || r.realizado),
    periodCosts: cashObra.lancamentos.filter(e => e.type === 'custo_realizado'),
    received: cashTotal('receita'),
    budget: totals.totalPrevisto,
    paid: cashTotal('custo_realizado'),
    period: range.isActive
      ? `${range.from ? formatDateBR(range.from) : 'Início'} a ${range.to ? formatDateBR(range.to) : 'último lançamento'}`
      : 'Todo o período da obra',
    imported: periodRows.sort((a, b) => a.data_baixa.localeCompare(b.data_baixa) || a.linha_origem - b.linha_origem),
    manual: obra.lancamentos.filter(entry => inPeriod(entry.date) || entry.type === 'custo_previsto'),
    cashReport:false as const,annualYear:undefined,
  };
}

type ObraReport = ReturnType<typeof prepareObraReport>;

function measurementBalance(row: ObraReport['measurements'][number]): number | null {
  if('netPending' in row)return Number(row.netPending)||0;
  return row.measured === null ? null : Math.max(0, Math.round((row.measured - row.received) * 100) / 100);
}

type BudgetRevision = { natureza: string; original: number; revisado: number; aprovacao?: string };
type BudgetAccrual = {
  competencia: string; natureza: string; ferias: number; decimo: number;
  item_ferias?: string; item_decimo?: string;
  // Full FPG values before deducting amounts already settled in the ledger.
  feriasOriginal?: number; decimoOriginal?: number;
};

function budgetRows(report: ObraReport, revisions: BudgetRevision[], accruals: BudgetAccrual[]) {
  const original = new Map<string, number>(report.baseBudget.map(r => [r.category, r.previsto]));
  const saved = new Map(revisions.map(r => [r.natureza, r]));
  const paid = new Map<string, number>(), reserved = new Map<string, number>();
  for (const e of report.periodCosts) {
    const name = e.costCategory?.trim() || report.obra.costCenters.find(c => c.id === e.costCenterId)?.category?.trim() || 'Geral';
    paid.set(name, (paid.get(name) ?? 0) + Math.round(e.amount * 100));
  }
  for (const r of accruals) {
    if ((report.range.from && r.competencia < report.range.from) || (report.range.to && r.competencia > report.range.to)) continue;
    for (const key of ['ferias', 'decimo'] as const) {
      const name = (key === 'ferias' ? r.item_ferias : r.item_decimo) || r.natureza;
      const cents = Math.round(Number(r[key] || 0) * 100);
      if (cents) reserved.set(name, (reserved.get(name) ?? 0) + cents);
    }
  }
  const labels: Record<string,string> = { aprovado:'Aprovado', reprovado:'Reprovado', pendente:'Pendente' };
  const names = new Set<string>([...original.keys(), ...saved.keys(), ...Object.keys(report.obra.approvedBudget ?? {}), ...paid.keys(), ...reserved.keys(), ...LABOR_COST_CATEGORIES]);
  const totals = [0,0,0,0,0,0];
  const numericRows: { name: string; budgetCents: number; spentCents: number }[] = [];
  function cells(name: string, values: number[], approval: string, total = false) {
    const [, , current, , spent, balance] = values;
    const pct = current > 0 ? spent * 100 / current : null;
    const status = !current && spent > 0 ? 'Desembolso sem orçamento' : balance < 0 ? 'Acima do orçamento'
      : pct === null ? 'Sem orçamento' : pct >= 100 ? 'Limite atingido' : pct >= 80 ? 'Atenção' : 'Dentro do orçamento';
    return [name, ...values.map(v => (v / 100).toLocaleString('pt-BR', {minimumFractionDigits:2, maximumFractionDigits:2})),
      pct === null ? '—' : pct.toFixed(1).replace('.', ',') + '%', total ? '' : status, approval].map(normalizePdfText);
  }
  const rows = Array.from(names).sort(compareBudgetNatures).map(name => {
    const r = saved.get(name);
    const base = original.get(name) ?? 0;
    const initial = Math.round(Number(r?.original ?? base) * 100);
    const revised = Math.round(Number(r?.revisado ?? base) * 100);
    const current = Math.round(Number(report.obra.approvedBudget?.[name] ?? base) * 100);
    const provision = reserved.get(name) ?? 0;
    const spent = (paid.get(name) ?? 0) + provision;
    const values = [initial, revised, current, provision, spent, current - spent];
    numericRows.push({ name, budgetCents: current, spentCents: spent });
    values.forEach((v,i) => totals[i] += v);
    return cells(name === 'Mão de Obra Direta e Indireta' ? 'Mão de obra sem divisão' : name, values, labels[r?.aprovacao ?? ''] ?? 'Não definido');
  });
  return { rows, numericRows, spentCents: totals[4], provisionCents: totals[3], total: cells('Total', totals, '', true) };
}

function drawVisibleBudgetOverruns(doc: JsPdfWithAutoTable, report: ObraReport, summary: BudgetOverrunSummary) {
  let y = getFinalY(doc,27) + 9;
  // Keep the same orientation as the preceding detailed budget table.
  const landscape = doc.internal.pageSize.getWidth() > doc.internal.pageSize.getHeight();
  const pageSafeY = doc.internal.pageSize.getHeight() - 16;
  const contentWidth = doc.internal.pageSize.getWidth() - 2*MARGIN_X;
  if (y + 28 + summary.rows.length * 8 > pageSafeY) {
    doc.addPage('a4',landscape ? 'landscape' : 'portrait');
    y = 21;
  }
  doc.setFont('helvetica','bold').setFontSize(13).setTextColor(...PALETTE.navy);
  doc.text('Itens que ultrapassaram o orçamento',MARGIN_X,y);
  doc.setFont('helvetica','normal').setFontSize(8).setTextColor(...PALETTE.slate500);
  doc.text(normalizePdfText(report.obra.code + ' | ' + report.period),MARGIN_X,y+5);
  doc.setTextColor(...PALETTE.rose).setFont('helvetica','bold').setFontSize(10);
  doc.text(normalizePdfText('Total excedido: '+formatCurrency(summary.excessCents/100)),MARGIN_X,y+11);
  doc.setFont('helvetica','normal').setFontSize(7.7).setTextColor(...PALETTE.slate700);
  const note = doc.splitTextToSize('Excesso = desembolsos menos orçamento. % = excesso / previsto. Itens sem verba não têm percentual individual. Mesmos filtros da tabela de orçamento.',contentWidth);
  doc.text(note,MARGIN_X,y+16);
  const startY=y+17+note.length*3;
  if(!summary.rows.length) {
    doc.setTextColor(...PALETTE.emerald).setFontSize(9);
    doc.text('Nenhum dos itens exibidos ultrapassou o valor previsto.',MARGIN_X,startY+3);
    return;
  }
  const currency = (cents: number) => normalizePdfText(formatCurrency(cents/100));
  const percent = (value: number | null) => value === null ? 'Sem orçamento' : formatOverrunPercent(value);
  autoTable(doc,{
    startY,margin:{top:20,left:MARGIN_X,right:MARGIN_X,bottom:18},
    head:[['Item do orçamento','Previsto','Desembolsos','Valor excedido','% acima']],
    body:summary.rows.map(row=>[normalizePdfText(row.nature.trim() || 'A classificar'),
      currency(row.plannedCents),currency(row.spentCents),currency(row.excessCents),normalizePdfText(percent(row.excessPercent))]),
    foot:[['Total dos itens acima',currency(summary.plannedCents),currency(summary.spentCents),currency(summary.excessCents),summary.excessPercent===null?'—':normalizePdfText(formatOverrunPercent(summary.excessPercent))]],
    showHead:'everyPage',showFoot:'lastPage',rowPageBreak:'avoid',theme:'striped',
    styles:{font:'helvetica',fontSize:8,cellPadding:1.6,overflow:'linebreak',valign:'middle',halign:'right'},
    columnStyles:landscape ? {0:{cellWidth:90,halign:'left'},1:{cellWidth:45},2:{cellWidth:45},3:{cellWidth:45},4:{cellWidth:44}} : {0:{cellWidth:57,halign:'left'},1:{cellWidth:30},2:{cellWidth:30},3:{cellWidth:34},4:{cellWidth:31}},
    headStyles:{fillColor:PALETTE.navy,textColor:255,fontStyle:'bold'},
    footStyles:{fillColor:PALETTE.navy,textColor:255,fontStyle:'bold'},
    didParseCell:({section,column,cell})=>{
      if(column.index===0)cell.styles.halign='left';
      if(section==='body' && column.index>=3){cell.styles.textColor=PALETTE.rose;cell.styles.fontStyle='bold'}
    }
  });
}

function drawDetailedBudget(doc: JsPdfWithAutoTable, report: ObraReport, visibleBudget?: VisibleBudget) {
  if (visibleBudget) {
    const dashboard = visibleBudget.layout === 'dashboard';
    doc.addPage('a4',dashboard ? 'landscape' : 'portrait');
    const body = visibleBudget.rows.map(row => row.map(value => normalizePdfText(value)));
    const subtotal = visibleBudget.subtotal.map(value => normalizePdfText(value));
    const footer = dashboard
      ? [[{content: subtotal[0], colSpan: 4, styles:{halign:'left' as const}}, subtotal[4], subtotal[5], subtotal[6], subtotal[7], subtotal[8], subtotal[9]]]
      : [subtotal];
    autoTable(doc, {
      startY:27, margin:{top:27,bottom:18,left:MARGIN_X,right:MARGIN_X},
      head:dashboard ? [['Data','Tipo','Centro de Custo','Item do orçamento','Qtd. / Un.','Previsto','Desembolsos','Valor ultrapassado','%\nultrapassada','Status']]
        : [['Item do orçamento','Previsto','Desembolsos']],
      body,
      foot:footer,
      showFoot:'lastPage',showHead:'everyPage',rowPageBreak:'avoid',
      theme:'striped',
      styles:{font:'helvetica',fontSize:dashboard?7.7:8.2,cellPadding:dashboard?1.4:1.7,valign:'middle',overflow:'linebreak'},
      headStyles:{fillColor:PALETTE.navy,textColor:255,fontSize:8,fontStyle:'bold'},
      footStyles:{fillColor:PALETTE.navy,textColor:255,fontStyle:'bold'},
      columnStyles:dashboard
        ? {0:{cellWidth:17},1:{cellWidth:19},2:{cellWidth:43},3:{cellWidth:42},
          4:{cellWidth:25,halign:'right'},5:{cellWidth:24,halign:'right'},6:{cellWidth:24,halign:'right'},
          7:{cellWidth:26,halign:'right'},8:{cellWidth:22,halign:'right'},9:{cellWidth:27,halign:'center'}}
        : {1:{cellWidth:37},2:{cellWidth:37}},
      didParseCell: ({column,section,cell,row}) => {
        if(dashboard) {
          if(column.index>=4&&column.index<=8)cell.styles.halign='right';
          if(section==='body') {
            if(column.index===5){cell.styles.textColor=PALETTE.blue;cell.styles.fontStyle='bold'}
            if(column.index===6){cell.styles.textColor=PALETTE.navy;cell.styles.fontStyle='bold'}
            if(column.index===7||column.index===8){cell.styles.textColor=PALETTE.rose;cell.styles.fontStyle='bold'}
            if(column.index===9){
              const status=body[row.index]?.[9];
              cell.styles.halign='center';cell.styles.fontStyle='bold';
              if(status==='Acima do orçamento'){cell.styles.textColor=PALETTE.rose;cell.styles.fillColor=PALETTE.roseBg}
              else if(status==='Desembolso sem orçamento'){cell.styles.textColor=[161,98,7];cell.styles.fillColor=[255,251,235]}
              else if(status==='Dentro do orçamento'){cell.styles.textColor=PALETTE.emerald;cell.styles.fillColor=PALETTE.emeraldBg}
              else {cell.styles.textColor=PALETTE.slate500;cell.styles.fillColor=PALETTE.slate50}
            }
          }
        } else if(column.index>0) {
          cell.styles.halign='right';
          cell.styles.fontStyle='bold';
          if(section==='body'&&column.index===1)cell.styles.textColor=PALETTE.blue;
        }
      },
      willDrawPage: () => {
        doc.setTextColor(...PALETTE.navy).setFont('helvetica','bold').setFontSize(15);
        doc.text('Orçamento da obra e desembolsos', MARGIN_X, 14);
        doc.setFont('helvetica','normal').setFontSize(9).setTextColor(...PALETTE.slate700);
        doc.text(normalizePdfText(report.obra.code + '  |  ' + report.period), MARGIN_X, 21);
      }
    });
    if(visibleBudget.overruns) drawVisibleBudgetOverruns(doc,report,visibleBudget.overruns);
  }
}

type LaborMonth = {
  payments: Partial<Record<LaborKey,number>>;
  month: string;
  payrollCents: number;
  otherCents: number;
  vacationCents: number;
  bonusCents: number;
  taxCents: number;
  fgtsFolhaCents: number;
  inssCents: number;
  unpaidProvisionCents: number;
  spentCents: number;
};
const LABOR_NATURES = ['Mão de Obra Direta','Mão de Obra Indireta'] as const;
const blankLaborMonth = (month: string): LaborMonth => ({payments:{},month,payrollCents:0,otherCents:0,vacationCents:0,bonusCents:0,taxCents:0,fgtsFolhaCents:0,inssCents:0,unpaidProvisionCents:0,spentCents:0});
const sumLaborMonths = (rows: LaborMonth[]) => rows.reduce((sum,row) => ({
  month:'',
  payments:Object.fromEntries(laborKeys.map(key=>[key,(sum.payments[key]??0)+(row.payments[key]??0)])),
  payrollCents:sum.payrollCents+row.payrollCents, otherCents:sum.otherCents+row.otherCents,
  vacationCents:sum.vacationCents+row.vacationCents, bonusCents:sum.bonusCents+row.bonusCents,
  taxCents:sum.taxCents+row.taxCents, fgtsFolhaCents:sum.fgtsFolhaCents+row.fgtsFolhaCents,
  inssCents:sum.inssCents+row.inssCents, unpaidProvisionCents:sum.unpaidProvisionCents+row.unpaidProvisionCents,
  spentCents:sum.spentCents+row.spentCents,
}),blankLaborMonth(''));

/** Monthly labor composition: cash by settlement, FPG by competence, without double counting. */
export function computeMonthlyLaborComposition(report: ObraReport, accruals: BudgetAccrual[]) {
  const importedById = new Map(report.imported.map(row => ['imported-cash:' + row.id + ':debito', row]));
  const map = new Map<string, Map<string,LaborMonth>>(LABOR_NATURES.map(name=>[name,new Map()]));
  const months = new Set<string>();
  let fgtsCents = 0;
  const get = (nature:string, date:string) => {
    const month=date.slice(0,7), bucket=map.get(nature);
    if(!bucket || !/^\d{4}-\d{2}$/.test(month)) return undefined;
    months.add(month);
    const value=bucket.get(month)??blankLaborMonth(month);bucket.set(month,value);return value;
  };
  const normTax = (v: string | null | undefined) => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  for(const entry of report.periodCosts){
    const source=importedById.get(entry.id), label=source?source.plano_financeiro:entry.description;
    const cents=Math.round(entry.amount*100);
    if(/\bFGTS\b/i.test(label||'')&&!/multa/i.test(source?.categoria_controladoria||'')&&!/multa/i.test(label||'')) fgtsCents+=cents;
    const nature=entry.costCategory?.trim()||report.obra.costCenters.find(c=>c.id===entry.costCenterId)?.category?.trim()||'Geral';
    const r=get(nature,entry.date);if(!r)continue;
    const payroll=source
      ? /^(Salário líquido|Rescisão líquida) — FPG [0-9]{2}[.][0-9]{2} — conciliado com folha$/.test(source.descricao_controladoria??'')
      : entry.description?.startsWith('Baixa gerencial pela planilha — FPG ');
    if(payroll)r.payrollCents+=cents;else r.otherCents+=cents;
    r.spentCents+=cents;
    const supplier=source?.contraparte??entry.supplierOrClient,doc=source?.documento??entry.documentNumber,desc=source?.descricao_controladoria??entry.description;
    const taxProvision=normTax(supplier)==='provisaodeimpostos'||normTax(doc).startsWith('provimpostos')||normTax(desc).startsWith('provisaodeimpostos');
    if(taxProvision)r.taxCents+=cents;
    // These are subsets of the reconciled cost entries, not new expenses.
    // Only monthly FGTS: do not mix termination-specific FGTS or fines into payroll.
    const fgtsFolha=normTax(desc).startsWith('fgtsfolha')||normTax(doc).startsWith('fgtsfolha');
    const rescissionOrFine=[source?.categoria_controladoria,source?.plano_financeiro,desc,doc]
      .some(value=>/rescis|multa/.test(normTax(value)));
    const inss=[source?.plano_financeiro,desc,doc].some(value=>/^(inss|encargossociaisinss)/.test(normTax(value)))
      || normTax(supplier)==='insspatronal';
    const fund=[source?.plano_financeiro,desc,doc].some(v=>normTax(v).includes('fgts'));
    const key=classifyLaborPayment((payroll?desc:label)?.trim()||'',payroll,taxProvision,fgtsFolha,rescissionOrFine,inss,fund);
    r.payments[key]=(r.payments[key]??0)+cents;
    if(!payroll&&!taxProvision){
      if(fgtsFolha&&!rescissionOrFine)r.fgtsFolhaCents+=cents;
      else if(inss)r.inssCents+=cents;
    }
  }
  for(const accrual of accruals){
    if((report.range.from&&accrual.competencia<report.range.from)||(report.range.to&&accrual.competencia>report.range.to))continue;
    for(const kind of ['ferias','decimo'] as const){
      const nature=(kind==='ferias'?accrual.item_ferias:accrual.item_decimo)||accrual.natureza;
      const r=get(nature,accrual.competencia);if(!r)continue;
      const original=Math.round(Number(kind==='ferias'?accrual.feriasOriginal??accrual.ferias:accrual.decimoOriginal??accrual.decimo)*100);
      const remaining=Math.round(Number(accrual[kind]||0)*100);
      if(kind==='ferias')r.vacationCents+=original;else r.bonusCents+=original;
      r.unpaidProvisionCents+=remaining;r.spentCents+=remaining;
    }
  }
  const sorted=Array.from(months).sort();
  const monthKeys=sorted.length?enumerateMonthKeys(sorted[0],sorted[sorted.length-1]):[];
  const groups=LABOR_NATURES.map(nature=>{
    const bucket=map.get(nature)!;
    const rows=monthKeys.map(month=>bucket.get(month)??blankLaborMonth(month));
    return {nature,rows,total:sumLaborMonths(rows)};
  });
  return {groups,fgtsCents};
}

const cashLaborLabels = ['Folha líquida baixada','Demais pagamentos','Férias pagas','13º pago','FGTS','INSS','Provisão de impostos'];
const cashLaborValues = (r: LaborMonth) => [r.payrollCents,(r.payments.otherSalary??0)+(r.payments.other??0),r.payments.vacation??0,r.payments.bonus??0,
       r.payments.fgts??0,r.inssCents,r.taxCents];

function drawPayrollCostSummary(
  doc: JsPdfWithAutoTable, report: ObraReport,
  groups: ReturnType<typeof computeMonthlyLaborComposition>['groups'],
  previousEndY: number,
) {
  if (report.cashReport) {
    const [direct,indirect]=groups.map(g=>g.total);
    const amounts=(a:number,b:number)=>[a,b,a+b].map(c=>normalizePdfText(formatCurrency(c/100)));
    const consolidate = report.obra.id === 'obra-17b2805f';
    const directValues = cashLaborValues(direct);
    const indirectValues = cashLaborValues(indirect);
    const body = consolidate
      ? cashLaborLabels.map((label,i)=>[label,...amounts(directValues[i],indirectValues[i])])
      : laborKeys.filter(k=>direct.payments[k] || indirect.payments[k])
          .map(k=>[laborLabels[k],...amounts(direct.payments[k]??0,indirect.payments[k]??0)]);
    for(const group of [direct,indirect]){
      if(cashLaborValues(group).reduce((n,v)=>n+v,0)!==group.spentCents || laborKeys.reduce((n,k)=>n+(group.payments[k]??0),0)!==group.spentCents)
        throw new Error('O resumo da folha diverge dos desembolsos mensais.');
    }
    doc.addPage('a4','landscape');
    doc.setFont('helvetica','bold').setFontSize(15).setTextColor(...PALETTE.navy);
    doc.text('Desembolsos da folha de pagamento',MARGIN_X,16);
    doc.setFont('helvetica','normal').setFontSize(9).setTextColor(...PALETTE.slate700);
    doc.text(normalizePdfText(report.obra.code+' | '+report.period+' | Pagamentos por data de baixa'),MARGIN_X,23);
    autoTable(doc,{
      startY:30,margin:{left:MARGIN_X,right:MARGIN_X,bottom:22},
      head:[['Composição','Mão de Obra Direta','Mão de Obra Indireta','Total']],
      body,foot:[['Total de desembolsos',...amounts(direct.spentCents,indirect.spentCents)]],
      theme:'striped',styles:{font:'helvetica',fontSize:10,cellPadding:2.5,halign:'right',textColor:PALETTE.navy},
      columnStyles:{0:{cellWidth:97,halign:'left'},3:{fontStyle:'bold'}},
      headStyles:{fillColor:PALETTE.navy,textColor:255},footStyles:{fillColor:PALETTE.navy,textColor:255},
    });
    doc.setFont('helvetica','normal').setFontSize(8.5).setTextColor(...PALETTE.slate700);
    const [directTermination,indirectTermination] = amounts(direct.payments.termination??0,indirect.payments.termination??0);
    doc.text(consolidate
      ? 'Rescisões já incluídas na folha líquida – mão de obra direta ' + directTermination + ' e indireta ' + indirectTermination + '.'
      : 'Os três primeiros componentes da folha líquida são salários conciliados, rescisões conciliadas e baixas pela planilha.',MARGIN_X,getFinalY(doc,150)+7);
    doc.text('Os valores já integram os desembolsos da obra. Cada pagamento é contado uma única vez.',MARGIN_X,getFinalY(doc,150)+13);
    return;
  }
  // Fit the standalone table below the monthly composition when possible.
  // Otherwise reserve a fresh landscape page rather than splitting the summary.
  let y=previousEndY+11;
  if(y+58>doc.internal.pageSize.getHeight()-18){
    doc.addPage('a4','landscape');
    y=15;
  }
  const columns=(r:LaborMonth)=>[r.payrollCents,r.fgtsFolhaCents,r.inssCents,r.taxCents,r.payrollCents+r.fgtsFolhaCents+r.inssCents+r.taxCents]
    .map(cents=>normalizePdfText(formatCurrency(cents/100)));
  const total=sumLaborMonths(groups.map(group=>group.total));
  doc.setFont('helvetica','bold').setFontSize(15).setTextColor(...PALETTE.navy);
  doc.text('Desembolsos da folha de pagamento',MARGIN_X,y);
  doc.setFont('helvetica','normal').setFontSize(9).setTextColor(...PALETTE.slate700);
  doc.text(normalizePdfText(report.obra.code+' | '+report.period+' | Valores já contabilizados, por baixa.'),MARGIN_X,y+6);
  autoTable(doc,{
    startY:y+10,margin:{top:20,bottom:18,left:MARGIN_X,right:MARGIN_X},
    head:[['Tipo de mão de obra','Folha','FGTS','INSS','Provisão de imposto','Total']],
    body:groups.map(group=>[normalizePdfText(group.nature),...columns(group.total)]),
    foot:[['Total geral',...columns(total)]],
    showFoot:'lastPage',showHead:'everyPage',rowPageBreak:'avoid',theme:'striped',
    styles:{font:'helvetica',fontSize:10,cellPadding:2.2,halign:'right',valign:'middle'},
    columnStyles:{0:{cellWidth:69,halign:'left'},1:{cellWidth:40},2:{cellWidth:40},3:{cellWidth:40},4:{cellWidth:40},5:{cellWidth:40}},
    headStyles:{fillColor:PALETTE.navy,textColor:255,fontStyle:'bold',fontSize:9.5},
    footStyles:{fillColor:PALETTE.navy,textColor:255,fontStyle:'bold'},
    didParseCell:({section,column,cell})=>{
      if(column.index===0)cell.styles.halign='left';
      if(section==='body'&&column.index===5){cell.styles.fontStyle='bold';cell.styles.textColor=PALETTE.navy;}
    }
  });
  const end=getFinalY(doc,y+43);
  doc.setFont('helvetica','normal').setFontSize(8).setTextColor(...PALETTE.slate700);
  doc.text('Folha: valores líquidos baixados, inclusive rescisões conciliadas. FGTS: somente mensal, sem rescisões e multas.',MARGIN_X,end+5);
  doc.text('INSS: baixas registradas. Provisão de imposto: encargos sobre férias e 13º lançados. Não somar novamente aos desembolsos da obra.',MARGIN_X,end+10);
}

function drawMonthlyLaborComposition(doc: JsPdfWithAutoTable, report: ObraReport, accruals: BudgetAccrual[], expected: {name:string;spentCents:number}[]) {
  const {groups,fgtsCents}=computeMonthlyLaborComposition(report,accruals);
  if(!groups[0].rows.length)return;
  for(const {nature,total} of groups){
    if(total.spentCents!==(expected.find(row=>row.name===nature)?.spentCents??0))
      throw new Error('A composição mensal da mão de obra não coincide com o gasto conciliado. Atualize os dados antes de exportar.');
  }
  const cash=report.cashReport;
  const monetary=(r:LaborMonth)=>(cash
    ? [...cashLaborValues(r),r.spentCents]
    : [r.payrollCents,r.otherCents,r.vacationCents,r.bonusCents,r.taxCents,r.unpaidProvisionCents,r.spentCents]).map(c=>normalizePdfText(formatCurrency(c/100)));
  for(const {nature,rows,total} of groups){
    doc.addPage('a4','landscape');
    autoTable(doc,{
      startY:40,margin:{top:40,bottom:20,left:MARGIN_X,right:MARGIN_X},
      head:cash?[['Mês',...cashLaborLabels,'Desembolsos']]:[['Mês','Folha líquida baixada','Outros pagamentos','Férias apuradas (FPG)','13º apurado (FPG)','Provisão de impostos','FPG não quitada','Desembolsos']],
      body:rows.map(row=>[formatMonthLabel(row.month),...monetary(row)]),
      foot:[['Total',...monetary(total)]],
      showHead:'everyPage',showFoot:'lastPage',rowPageBreak:'avoid',theme:'striped',
      styles:{font:'helvetica',fontSize:8.1,cellPadding:1.6,halign:'right',valign:'middle',overflow:'linebreak'},
      columnStyles:cash?{0:{cellWidth:21,halign:'left'},8:{cellWidth:35}}:{0:{cellWidth:24,halign:'left'},1:{cellWidth:35},2:{cellWidth:35},3:{cellWidth:34},4:{cellWidth:34},5:{cellWidth:35},6:{cellWidth:35},7:{cellWidth:37}},
      headStyles:{fillColor:PALETTE.navy,textColor:255,fontStyle:'bold',fontSize:8},
      footStyles:{fillColor:PALETTE.navy,textColor:255,fontStyle:'bold'},
      willDrawPage:()=>{
        const pageW=doc.internal.pageSize.getWidth();
        doc.setFont('helvetica','bold').setFontSize(15).setTextColor(...PALETTE.navy);
        doc.text('Composição da mão de obra - mês a mês',MARGIN_X,13);
        doc.setFontSize(11).setTextColor(...PALETTE.blue);
        doc.text(normalizePdfText(nature),MARGIN_X,20);
        doc.text(normalizePdfText(formatCurrency(total.spentCents/100)),pageW-MARGIN_X,20,{align:'right'});
        doc.setFont('helvetica','normal').setFontSize(8).setTextColor(...PALETTE.slate700);
        doc.text(normalizePdfText(report.obra.code+' | '+report.period+(cash?' | Pagamentos por data de baixa':' | Pagamentos por baixa; FPG por competência.')),MARGIN_X,25.5);
        doc.text(cash?'A folha líquida inclui salários pagos e rescisões líquidas. Demais pagamentos incluem outros salários.':'Férias, 13º e provisão de impostos são informativos: não somar novamente aos desembolsos.',MARGIN_X,30.5);
        doc.text(cash?'O total mensal soma as parcelas da linha. Apenas valores com baixa entram no cálculo.':'Desembolsos = folha líquida baixada + outros pagamentos + FPG não quitada.',MARGIN_X,35.5);
      },
      didParseCell:({section,column,cell})=>{
        if(column.index===0)cell.styles.halign='left';
        if(!cash && section==='body' && [3,4,5].includes(column.index))cell.styles.textColor=PALETTE.slate500;
        if(section==='body' && column.index===(cash?8:7)){cell.styles.fontStyle='bold';cell.styles.textColor=PALETTE.navy}
      }
    });
  }
  let previousEndY=getFinalY(doc,40);
  if(!cash && fgtsCents!==0) {
    let y=previousEndY+7;
    if(y>doc.internal.pageSize.getHeight()-17){doc.addPage('a4','landscape');y=20}
    doc.setFont('helvetica','normal').setFontSize(8.5).setTextColor(...PALETTE.navy);
    doc.text(normalizePdfText('FGTS global, sem multa de 40%: '+formatCurrency(fgtsCents/100)+' - já contabilizado nos desembolsos da obra.'),MARGIN_X,y);
    previousEndY=y;
  }
  drawPayrollCostSummary(doc,report,groups,previousEndY);
}


/**
 * Draw the outcome and the share of the available base that was used.
 * A deficit is shown beyond the reference rather than clamped to 100%.
 */
function drawExecutiveUtilization(doc: jsPDF, y: number, label: string, base: number, spent: number, balanceLabel: string) {
  const spentPositive = Math.max(0, spent);
  const basePositive = Math.max(0, base);
  const scale = Math.max(basePositive, spentPositive, 1);
  const trackW = CONTENT_W;
  const within = Math.min(spentPositive, basePositive);
  const balance = Math.max(0, basePositive - spentPositive);
  const over = Math.max(0, spentPositive - basePositive);
  const pct = base > 0 ? formatPercent(spent / base * 100) : 'Sem base';
  doc.setFont('helvetica','bold').setFontSize(9).setTextColor(...PALETTE.navy);
  doc.text(normalizePdfText(label), MARGIN_X, y);
  doc.setTextColor(...(over > 0 ? PALETTE.rose : PALETTE.blue));
  doc.text(normalizePdfText(pct), PAGE_W - MARGIN_X, y, {align:'right'});
  doc.setFillColor(...PALETTE.slate200);
  doc.roundedRect(MARGIN_X,y+3,trackW,4.5,1.2,1.2,'F');
  // Draw only real, nonzero segment widths.
  let x = MARGIN_X;
  const segment = (value:number, color:[number,number,number]) => {
    const width = trackW * value / scale;
    if (width <= 0) return;
    doc.setFillColor(...color);
    doc.rect(x,y+3,width,4.5,'F');
    x += width;
  };
  segment(within, PALETTE.blue);
  segment(balance, [163, 205, 187]);
  segment(over, PALETTE.rose);
  doc.setFont('helvetica','normal').setFontSize(8).setTextColor(...PALETTE.slate700);
  doc.text(normalizePdfText('Desembolsos: ' + formatCurrency(spent)), MARGIN_X, y+12.5);
  doc.setTextColor(...(base-spent < 0 ? PALETTE.rose : PALETTE.slate700));
  doc.text(normalizePdfText(balanceLabel + ': ' + formatSignedCurrency(base-spent)), PAGE_W-MARGIN_X, y+12.5, {align:'right'});
  return y+21;
}

function drawExecutiveCostChart(doc: jsPDF, y: number, rows: { name:string; budgetCents:number; spentCents:number }[]) {
  const top = rows.filter(row => row.spentCents > 0).sort((a,b) => b.spentCents-a.spentCents).slice(0,5);
  doc.setFont('helvetica','bold').setFontSize(11).setTextColor(...PALETTE.navy);
  doc.text('Maiores desembolsos',MARGIN_X,y);
  doc.setFont('helvetica','normal').setFontSize(7.2).setTextColor(...PALETTE.slate500);
  doc.text('Até cinco naturezas por volume de desembolsos.',MARGIN_X,y+5);
  if (!top.length) {
    doc.text('Nenhum desembolso registrado no período.',MARGIN_X,y+13);
    return;
  }
  const lx = MARGIN_X + 2, legendY = y+9;
  const hasBudget = rows.some(row=>row.budgetCents>0);
  if(hasBudget){
  doc.setFillColor(203,213,225); doc.rect(lx,legendY,4,2.3,'F');
  doc.text('Orçamento vigente',lx+6,legendY+2);
  doc.setFillColor(...PALETTE.blue); doc.rect(lx+40,legendY,4,2.3,'F');
  doc.text('Desembolsos',lx+46,legendY+2);
  doc.setFillColor(...PALETTE.rose); doc.rect(lx+75,legendY,4,2.3,'F');
  doc.text('Acima do orçamento / sem verba',lx+81,legendY+2);
  }
  const scale = Math.max(1,...top.flatMap(r => [r.budgetCents,r.spentCents]));
  const barW = CONTENT_W - 78;
  const labelX = MARGIN_X + barW + 5;
  const right = PAGE_W - MARGIN_X;
  top.forEach((row,i) => {
    const yy = y+17+i*12.2;
    const over = hasBudget && row.spentCents>row.budgetCents;
    doc.setFont('helvetica','bold').setFontSize(8).setTextColor(...PALETTE.navy);
    const label = normalizePdfText(row.name === 'Mão de Obra Direta e Indireta' ? 'Mão de obra sem divisão' : row.name);
    doc.text(doc.splitTextToSize(label,barW-3)[0] || '',lx,yy);
    doc.setFont('helvetica','normal').setFontSize(7.3).setTextColor(...PALETTE.slate700);
    doc.text('VERBA (ORÇAMENTO):',labelX,yy+0.8);
    doc.text(row.budgetCents>0 ? normalizePdfText(formatCurrency(row.budgetCents/100)) : 'Sem verba prevista',right,yy+0.8,{align:'right'});
    doc.setFont('helvetica','bold').setTextColor(...(over?PALETTE.rose:PALETTE.blue));
    doc.text('DESEMBOLSO:',labelX,yy+5.8);
    doc.text(normalizePdfText(formatCurrency(row.spentCents/100)),right,yy+5.8,{align:'right'});
    doc.setFillColor(241,245,249); doc.rect(MARGIN_X,yy+2,barW,5,'F');
    if (row.budgetCents>0) { doc.setFillColor(203,213,225);doc.rect(MARGIN_X,yy+2,barW*row.budgetCents/scale,2.1,'F'); }
    doc.setFillColor(...(over?PALETTE.rose:PALETTE.blue));
    doc.rect(MARGIN_X,yy+4.5,barW*row.spentCents/scale,2.1,'F');
  });
}

/** Monthly report uses the same reconciled projection and columns as Visão geral. */
function reportMonthlySeries(report: ObraReport, accruals: BudgetAccrual[]): MonthlyBillingPoint[] {
  if(report.cashReport)return computeReceivedMonthlyBillingSeries(report.obra);
  const entries: Lancamento[] = accruals.flatMap((row, index) =>
    (['ferias', 'decimo'] as const).filter(kind => Math.round(Number(row[kind] || 0) * 100) !== 0)
      .map(kind => ({
        id: 'report-provision:' + index + ':' + kind,
        type: 'custo_realizado' as const,
        costCenterId: null,
        date: row.competencia,
        description: kind === 'ferias' ? 'Provisão de férias' : 'Provisão de 13º',
        supplierOrClient: '',
        documentNumber: '',
        amount: Math.round(Number(row[kind] || 0) * 100) / 100,
        status: 'Pendente' as const,
        costCategory: (kind === 'ferias' ? row.item_ferias : row.item_decimo) || row.natureza,
      })));
  return computeReceivedMonthlyBillingSeries(buildReconciledMonthlyObra(
    report.obra, report.reconciledEntries, entries, report.range.from ?? '', report.range.to ?? ''
  ));
}

function monthlyTotals(series: MonthlyBillingPoint[]) {
  return series.reduce((total, row) => ({
    received: total.received + Math.round(row.faturamentoPago * 100),
    pending: total.pending + Math.round(row.faturamentoPendente * 100),
    cost: total.cost + Math.round(row.custoRealizado * 100),
    result: total.result + Math.round(row.saldoMes * 100),
  }), { received: 0, pending: 0, cost: 0, result: 0 });
}

function monthlySignature(series: MonthlyBillingPoint[]) {
  return JSON.stringify(series.filter(row => row.faturamentoPago || row.faturamentoPendente || row.custoRealizado)
    .map(row => [row.monthKey, ...Object.values(monthlyTotals([row]))]));
}

function drawMonthlyPerformance(
  doc: JsPdfWithAutoTable,
  report: ObraReport,
  series: MonthlyBillingPoint[],
  header: (title: string) => number,
) {
  const active = series.filter(row => row.faturamentoMedido !== 0 || row.custoRealizado !== 0 || row.custoPrevisto > 0 || row.faturamentoPendente > 0);
  const rows = active.length ? active : series.slice(0, 6);
  const totals = monthlyTotals(series);
  const pages = Math.max(1, Math.ceil(rows.length / 18));
  const money = (value: number) => normalizePdfText(formatCurrency(value));
  for (let page = 0; page < pages; page++) {
    const group = rows.slice(page * 18, (page + 1) * 18);
    doc.addPage('a4', 'portrait');
    const y = header('Recebimentos e desembolsos mensais');
    doc.setFont('helvetica', 'bold').setFontSize(12).setTextColor(...PALETTE.navy);
    doc.text('Recebimentos e desembolsos mensais', MARGIN_X, y + 4);
    doc.setFont('helvetica', 'normal').setFontSize(8).setTextColor(...PALETTE.slate500);
    const note = doc.splitTextToSize(report.cashReport?'Recebimentos e desembolsos pela data de baixa. Valores em aberto não entram no resultado financeiro.':'Recebimentos líquidos e custos pagos por baixa, mais provisões não quitadas por competência. Valores a receber não entram no resultado.', CONTENT_W);
    doc.text(note, MARGIN_X, y + 10);
    const legendY = y + 10 + note.length * 3.3 + 2;
    doc.setFillColor(...PALETTE.emerald); doc.rect(MARGIN_X, legendY, 3.5, 3, 'F');
    doc.setTextColor(...PALETTE.slate700); doc.text('Recebimentos', MARGIN_X + 5, legendY + 2.7);
    doc.setFillColor(...PALETTE.blue); doc.rect(MARGIN_X + 42, legendY, 3.5, 3, 'F');
    doc.text('Desembolsos', MARGIN_X + 47, legendY + 2.7);
    const plotX = MARGIN_X + 23, plotY = legendY + 9, plotW = CONTENT_W - 23, plotH = 39;
    const values = group.flatMap(row => [row.faturamentoPago, row.custoRealizado]);
    const min = Math.min(0, ...values), max = Math.max(1, ...values);
    const valueY = (value: number) => plotY + plotH - (value - min) / (max - min) * plotH;
    const zeroY = valueY(0);
    for (let tick = 0; tick <= 3; tick++) {
      const value = min + (max - min) * tick / 3;
      const yy = valueY(value);
      doc.setDrawColor(...PALETTE.slate200).setLineWidth(0.2);
      doc.line(plotX, yy, plotX + plotW, yy);
      doc.setFontSize(7).setTextColor(...PALETTE.slate500);
      doc.text(normalizePdfText(formatCompactCurrency(value)), plotX - 2, yy + 0.8, {align:'right'});
    }
    doc.setDrawColor(...PALETTE.slate500).setLineWidth(0.3);
    doc.line(plotX, zeroY, plotX + plotW, zeroY);
    const step = plotW / Math.max(1, group.length), barW = Math.min(4.5, step * 0.34);
    group.forEach((row, index) => {
      const center = plotX + step * (index + 0.5);
      const bar = (value: number, x: number, color: [number,number,number]) => {
        if (!value) return;
        const vy = valueY(value);
        doc.setFillColor(...color);
        doc.rect(x, Math.min(zeroY, vy), barW, Math.abs(zeroY - vy), 'F');
      };
      bar(row.faturamentoPago, center-barW-0.5, PALETTE.emerald);
      bar(row.custoRealizado, center+0.5, PALETTE.blue);
      doc.setFont('helvetica','normal').setFontSize(6.7).setTextColor(...PALETTE.slate700);
      doc.text(row.label, center, plotY+plotH+4, {align:'center'});
    });
    const body = group.length ? group.map(row => [
      row.label, money(row.faturamentoPago), money(row.faturamentoPendente),
      money(row.custoRealizado), normalizePdfText(formatSignedCurrency(row.saldoMes)),
    ]) : [['Sem movimento', '—', '—', '—', '—']];
    const last = page === pages - 1;
    autoTable(doc, {
      startY: plotY+plotH+9,
      margin: {top:20,left:MARGIN_X,right:MARGIN_X,bottom:18},
      head: [['Mês','Recebimentos','A receber','Desembolsos','Resultado financeiro']],
      body,
      foot: last ? [['Total', money(totals.received/100), money(totals.pending/100), money(totals.cost/100), normalizePdfText(formatSignedCurrency(totals.result/100))]] : undefined,
      showHead:'everyPage', showFoot:'lastPage', rowPageBreak:'avoid', theme:'striped',
      styles:{font:'helvetica',fontSize:8.5,cellPadding:1.65,overflow:'linebreak',valign:'middle',halign:'right'},
      headStyles:{fillColor:PALETTE.navy,textColor:255,fontSize:8},
      footStyles:{fillColor:PALETTE.navy,textColor:255,fontStyle:'bold'},
      columnStyles:{0:{cellWidth:22,halign:'left'},1:{cellWidth:40},2:{cellWidth:38},3:{cellWidth:40},4:{cellWidth:42}},
      didParseCell:({section,column,cell,row})=>{
        if(column.index===0) cell.styles.halign='left';
        if(section!=='body'||!group[row.index])return;
        const point = group[row.index];
        if(column.index===1) cell.styles.textColor=PALETTE.emerald;
        if(column.index===2 && point.faturamentoPendente>0) cell.styles.textColor=[161,98,7];
        if(column.index===4) {
          cell.styles.textColor=point.saldoMes<0?PALETTE.rose:PALETTE.emerald;
          cell.styles.fontStyle='bold';
        }
      }
    });
  }
}

function drawMeasuredCash(doc:JsPdfWithAutoTable, obra:Obra, filter?:ExpenseReportFilter) {
  const data=measuredCash(obra,filter);
  if(!data) return;
  const {received,spent,series,rows}=data;
  const value=(cents:number)=>normalizePdfText((cents/100).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2}));
  const first=series[0].key, last=series[series.length-1].key;
  for(let start=0;start<series.length;start+=12){
    const months=series.slice(start,start+12);
    const title=obra.code+' · '+obra.name;
    doc.addPage('a4','landscape');
    autoTable(doc,{
      margin:{left:10,right:10,top:36,bottom:16},startY:36,
      head:[['Natureza','Desembolsos','% dos receb.',...months.map(m=>formatMonthLabel(m.key))]],
      body:rows.map(row=>[normalizePdfText(row.name),value(row.spent),normalizePdfText(receiptShare(row.spent,received)),
        ...months.map(m=>value(row.monthly.get(m.key)??0))]),
      foot:[
        ['Desembolsos',value(spent),normalizePdfText(receiptShare(spent,received)),...months.map(m=>value(m.spent))],
        ['Recebimentos',value(received),'',...months.map(m=>value(m.received))],
        ['% dos recebimentos',normalizePdfText(receiptShare(spent,received)),'',...months.map(m=>normalizePdfText(receiptShare(m.spent,m.received)))],
      ],
      showFoot:'lastPage',rowPageBreak:'avoid',theme:'striped',
      styles:{font:'helvetica',fontSize:6.9,cellPadding:1.4,halign:'right',valign:'middle',textColor:PALETTE.navy},
      headStyles:{fillColor:PALETTE.navy,textColor:PALETTE.white},
      footStyles:{fillColor:PALETTE.navy,textColor:PALETTE.white},
      columnStyles:{0:{cellWidth:49,halign:'left'},1:{cellWidth:23,fontStyle:'bold'},2:{cellWidth:19,fontStyle:'bold'}},
      alternateRowStyles:{fillColor:PALETTE.slate50},
      willDrawPage:()=>{
        doc.setFont('helvetica','bold').setFontSize(9).setTextColor(...PALETTE.blue);
        doc.text(normalizePdfText(title),10,9,{maxWidth:272});
        doc.setFontSize(14).setTextColor(...PALETTE.navy);
        doc.text('Desembolsos por natureza e evolução mensal',10,18);
        doc.setFont('helvetica','normal').setFontSize(8);
        doc.text(normalizePdfText(formatMonthLabel(first)+' a '+formatMonthLabel(last)+'   |   Recebimentos '+formatCurrency(received/100)+'   |   Desembolsos '+formatCurrency(spent/100)+'   |   Participação '+receiptShare(spent,received)),10,25);
        doc.setTextColor(...PALETTE.slate700);
        doc.text('Valores em R$. A participação de cada natureza usa os recebimentos da obra no período completo. O traço indica ausência de recebimentos positivos.',10,31);
      }
    });
  }
}

/** Last-page audit notes. These values are assembled from the report data,
 * not embedded in the application bundle, so they follow the selected scope. */
function drawObraAuditNotes(doc: JsPdfWithAutoTable, report: ObraReport) {
  if (report.obra.id !== 'obra-17b2805f') return;
  type AuditRow = { competence: string; date: string; kind: 'F' | 'D'; direct: number; indirect: number; directCount: number; indirectCount: number };
  const grouped = new Map<string, AuditRow>();
  for (const entry of report.periodCosts) {
    if (entry.status !== 'Pago' || entry.id.startsWith('imported-cash:')) continue;
    const match = /^FPG (\d{2})\.(\d{2})\s*\/\s*([FD])\s*\/\s*GER$/i.exec(entry.documentNumber?.trim() || '');
    if (!match) continue;
    const nature = entry.costCategory?.trim();
    if (nature !== 'Mão de Obra Direta' && nature !== 'Mão de Obra Indireta') continue;
    const date = entry.settlementDate || entry.date;
    const competence = '20' + match[1] + '-' + match[2];
    if (!date || date.slice(0, 7) <= competence) continue;
    const kind = match[3].toUpperCase() as 'F' | 'D';
    const key = competence + '|' + date + '|' + kind;
    const row = grouped.get(key) ?? {competence, date, kind, direct: 0, indirect: 0, directCount: 0, indirectCount: 0};
    if (nature === 'Mão de Obra Direta') {
      row.direct += Math.round(entry.amount * 100);
      row.directCount++;
    } else {
      row.indirect += Math.round(entry.amount * 100);
      row.indirectCount++;
    }
    grouped.set(key, row);
  }
  const rows = [...grouped.values()];
  const months = [...new Set(rows.map(r => r.competence))].sort();
  const dates = [...new Set(rows.map(r => r.date))].sort();
  const money = (cents: number) => normalizePdfText(formatCurrency(cents / 100));
  const number = (cents: number) => (cents / 100).toLocaleString('pt-BR', {minimumFractionDigits: 2, maximumFractionDigits: 2});
  const sum = (subset: AuditRow[]) => subset.reduce((s, r) => s + r.direct + r.indirect, 0);
  const total = sum(rows);
  const groups = (['F', 'D'] as const).flatMap(kind => {
    const subset = rows.filter(r => r.kind === kind);
    return (['direct', 'indirect'] as const).map(side => ({
      name: (side === 'direct' ? 'MOD' : 'MOI') + ' - ' + (kind === 'F' ? 'Férias' : '13º salário'),
      amount: subset.reduce((s, r) => s + r[side], 0),
      count: subset.reduce((s, r) => s + (side === 'direct' ? r.directCount : r.indirectCount), 0),
      side, kind,
    }));
  }).sort((a,b) => (a.side === b.side ? (a.kind === b.kind ? 0 : a.kind === 'F' ? -1 : 1) : a.side === 'direct' ? -1 : 1));
  const count = groups.reduce((s, g) => s + g.count, 0);
  const directTotal = groups.filter(g => g.side === 'direct').reduce((s, g) => s + g.amount, 0);
  const indirectTotal = total - directTotal;
  const lastFpg = months[months.length - 1];

  doc.addPage('a4', 'portrait');
  doc.setFont('helvetica', 'bold').setFontSize(17).setTextColor(...PALETTE.navy);
  doc.text('NOTAS E OBSERVAÇÕES', MARGIN_X, 16);
  doc.setFont('helvetica', 'normal').setFontSize(8.5).setTextColor(...PALETTE.slate700);
  doc.text(normalizePdfText(report.obra.code + ' | ' + report.period), MARGIN_X, 23);
  let y = drawSectionHeading(doc, 28, 'NOTA 01 - Mão de Obra Direta e Indireta',
    'Divergência nas datas de baixa de férias e 13º salário');
  const paragraph = (value: string, bold = false, gap = 2.6) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal').setFontSize(bold ? 9.1 : 8.8).setTextColor(...PALETTE.navy);
    const lines = doc.splitTextToSize(normalizePdfText(value), CONTENT_W);
    y = ensureSpace(doc, y, lines.length * 3.65 + gap);
    doc.text(lines, MARGIN_X, y, {lineHeightFactor: 1.18});
    y += lines.length * 3.65 + gap;
  };
  if (!rows.length) {
    paragraph('Não há baixas gerenciais de férias e 13º de competências anteriores no período selecionado. Consulte o relatório completo para a conferência.');
    return;
  }
  const reference = formatMonthLabel(months[0]) + ' a ' + formatMonthLabel(lastFpg);
  paragraph('Origem dos valores e metodologia de apuração', true, 1.2);
  paragraph('Foram identificados ' + count + ' lançamentos gerenciais marcados como pagos, no total de ' + money(total) +
    ', com baixas em ' + dates.map(formatDateBR).join(', ') + '. As referências dos documentos (F = férias; D = 13º; GER = gerencial) identificam as competências de origem (' +
    reference + '). Os valores abaixo resultam da soma dos lançamentos por FPG, natureza (MOD/MOI), verba e data de baixa.');
  const tableStyle = {
    theme: 'striped' as const, showFoot: 'lastPage' as const, rowPageBreak: 'avoid' as const,
    margin: {left: MARGIN_X, right: MARGIN_X, top: 18, bottom: 20},
    styles: {font: 'helvetica' as const, fontSize: 8, cellPadding: 1.2, halign: 'right' as const, valign: 'middle' as const},
    headStyles: {fillColor: PALETTE.navy, textColor: 255, fontSize: 7.8},
    footStyles: {fillColor: PALETTE.navy, textColor: 255, fontStyle: 'bold' as const},
    didParseCell: ({column, cell}: import('jspdf-autotable').CellHookData) => {
      if(column.index === 0) cell.styles.halign = 'left';
    },
  };
  autoTable(doc, {
    ...tableStyle, startY: y,
    head: [['Grupo', 'Quantidade de lançamentos', 'Valor']],
    body: groups.map(g => [g.name, String(g.count), money(g.amount)]),
    foot: [['Total', String(count), money(total)]],
    columnStyles: {0: {cellWidth: 92, halign: 'left'}, 1: {cellWidth: 45}, 2: {cellWidth: 45, fontStyle: 'bold'}},
  });
  y = getFinalY(doc, y + 31) + 5.5;
  paragraph('Detalhamento por competência e data de baixa (valores em R$, MOD e MOI somadas)', true, 1);
  const referenceLabel = (month: string) => 'FPG ' + month.slice(2, 4) + '.' + month.slice(5);
  const cell = (month: string, date: string, kind: 'F' | 'D') => sum(rows.filter(r =>
    r.competence === month && r.date === date && r.kind === kind));
  if (dates.length <= 2) {
    const headers = dates.flatMap(date => ['Férias\n' + formatDateBR(date), '13º\n' + formatDateBR(date)]);
    autoTable(doc, {
      ...tableStyle, startY: y,
      head: [['Referência', ...headers, 'Total']],
      body: months.map(month => [
        referenceLabel(month),
        ...dates.flatMap(date => [number(cell(month, date, 'F')), number(cell(month, date, 'D'))]),
        number(sum(rows.filter(r => r.competence === month))),
      ]),
      foot: [['Total', ...dates.flatMap(date => [
        number(sum(rows.filter(r => r.date === date && r.kind === 'F'))),
        number(sum(rows.filter(r => r.date === date && r.kind === 'D'))),
      ]), number(total)]],
      styles: {...tableStyle.styles, cellPadding: 0.85, fontSize: 7.8},
      columnStyles: {0: {cellWidth: 24, halign: 'left'}, [headers.length + 1]: {cellWidth: 30, fontStyle: 'bold'}},
    });
  } else {
    const byDate = months.flatMap(month => dates.map(date => ({month, date, f: cell(month,date,'F'), d:cell(month,date,'D')}))
      .filter(r => r.f || r.d));
    autoTable(doc, {
      ...tableStyle, startY: y,
      head: [['Referência', 'Data da baixa', 'Férias', '13º salário', 'Total']],
      body: byDate.map(r => [referenceLabel(r.month), formatDateBR(r.date), number(r.f), number(r.d), number(r.f+r.d)]),
      foot: [['Total', '', number(sum(rows.filter(r => r.kind==='F'))), number(sum(rows.filter(r => r.kind==='D'))), number(total)]],
      columnStyles: {0:{halign:'left'},1:{halign:'left'},4:{fontStyle:'bold'}},
    });
  }
  y = getFinalY(doc, y + 65) + 5.5;
  paragraph('Fundamentação da conclusão', true, 1);
  paragraph('A conferência de auditoria cruzou os lançamentos da Controladoria, as competências da base de encargos das FPGs, os registros de confirmação gerencial de quitação e a movimentação financeira importada. Os valores apurados referem-se a ' +
    reference + ', mas as baixas acima são posteriores. Na conferência inicial, não foram identificados desembolsos correspondentes no movimento financeiro importado. A baixa gerencial não comprova, por si só, a data do efetivo pagamento.');
  paragraph('Questionamento ao Financeiro e Recursos Humanos', true, 1);
  const cutoff = report.annualYear === 'all' && !report.range.isActive
    ? 'Considerando o encerramento do efetivo informado ao fim de ' + formatMonthLabel(lastFpg)
    : 'Considerando o encerramento do efetivo informado para a obra';
  paragraph(cutoff + ', esclarecer o motivo das datas de baixa, confirmar se correspondem a pagamentos efetivos ou regularizações gerenciais, apresentar os comprovantes de ' +
    money(total) + ' e validar a apropriação ao centro de custo da obra. Total MOD: ' + money(directTotal) + '; MOI: ' + money(indirectTotal) + '.');
  if (lastFpg) {
    const fgts = report.imported.filter(row => {
      const label = row.descricao_controladoria || '';
      const match = /FGTS FOLHA.*?FPG (\d{2})\.(\d{2})/i.exec(label);
      return match && '20' + match[1] + '-' + match[2] === lastFpg && row.data_baixa.slice(0, 7) > lastFpg;
    });
    if (fgts.length) {
      const cents = fgts.reduce((s, row) => s + Math.round(Number(row.debito) * 100), 0);
      const fgtsDates = [...new Set(fgts.map(row => formatDateBR(row.data_baixa)))].join(', ');
      paragraph('FGTS da última FPG (' + formatMonthLabel(lastFpg) + '): ' + money(cents) +
        ', com baixa em ' + fgtsDates + ', compatível com o recolhimento no mês subsequente.');
    }
  }
  paragraph('Situação: pendente de conciliação e esclarecimento pelos departamentos responsáveis.', true);
}

export function buildExecutiveObraPdf(report: ObraReport, revisions: BudgetRevision[] = [], accruals: BudgetAccrual[] = [], visibleBudget?: VisibleBudget, visibleMonthly?: MonthlyBillingPoint[]) {
  const { obra, budget, paid, received, measurements, period } = report;
  const { spentCents, provisionCents, numericRows } = budgetRows(report, revisions, accruals);
  if (spentCents !== Math.round(paid * 100) + provisionCents) {
    throw new Error('O total por natureza diverge dos pagamentos e provisões. Confira os lançamentos antes de exportar.');
  }
  const recalculatedMonthly = reportMonthlySeries(report, accruals);
  if (visibleMonthly && monthlySignature(visibleMonthly) !== monthlySignature(recalculatedMonthly)) {
    throw new Error('Os valores mensais mudaram desde a última atualização. Recarregue a obra antes de gerar o relatório.');
  }
  const monthlySeries = visibleMonthly ?? recalculatedMonthly;
  const monthly = monthlyTotals(monthlySeries);
  if (monthly.received !== Math.round(received * 100) || monthly.cost !== spentCents || monthly.result !== monthly.received - monthly.cost) {
    throw new Error('O resultado mensal não confere com o total conciliado da obra. Atualize os dados antes de exportar.');
  }
  const spent = spentCents / 100;
  const profit = (Math.round(received * 100) - spentCents) / 100;
  const margin = received>0 ? new Intl.NumberFormat('pt-BR',{style:'percent',minimumFractionDigits:2,maximumFractionDigits:2}).format(profit/received) : '—';
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true }) as JsPdfWithAutoTable;
  const header = (title: string) => drawExecutiveHeaderBanner(doc, {
    eyebrow: 'Controladoria Projetele · ' + title,
    title: obra.code + ' - ' + obra.name,
    subtitle: 'Cliente: '+ (obra.client || 'Não informado') + ' | ' + period,
    badge: obra.status,
    emittedAtLabel: formatEmittedAtBR(),
  });

  // Page 1: outcome first, then the two bases and the principal costs.
  header('Visão executiva');
  const heroY = 42, heroH = 35;
  doc.setFillColor(...PALETTE.navy);
  doc.roundedRect(MARGIN_X,heroY,CONTENT_W,heroH,2.2,2.2,'F');
  doc.setFont('helvetica','bold').setFontSize(8.2).setTextColor(203,213,225);
  doc.text('RESULTADO FINANCEIRO',MARGIN_X+5,heroY+7);
  doc.setFontSize(22).setTextColor(...(profit < 0 ? [253,164,175] as [number,number,number] : [110,231,183] as [number,number,number]));
  const value = normalizePdfText(formatSignedCurrency(profit));
  while (doc.getTextWidth(value)>CONTENT_W-57 && doc.getFontSize()>12) doc.setFontSize(doc.getFontSize()-1);
  doc.text(value,MARGIN_X+5,heroY+19);
  doc.setFont('helvetica','normal').setFontSize(8).setTextColor(203,213,225);
  doc.text(provisionCents?'Recebimentos menos desembolsos e provisões':'Recebimentos menos desembolsos',MARGIN_X+5,heroY+29);
  doc.setDrawColor(71,85,105);doc.setLineWidth(0.3);
  doc.line(PAGE_W-MARGIN_X-46,heroY+6,PAGE_W-MARGIN_X-46,heroY+29);
  doc.setFont('helvetica','bold').setFontSize(8.2).setTextColor(203,213,225);
  doc.text('MARGEM',PAGE_W-MARGIN_X-5,heroY+9,{align:'right'});
  doc.setFontSize(17).setTextColor(...(profit<0 ? [253,164,175] as [number,number,number] : [110,231,183] as [number,number,number]));
  while (doc.getTextWidth(normalizePdfText(margin))>36 && doc.getFontSize()>8) doc.setFontSize(doc.getFontSize()-1);
  doc.text(normalizePdfText(margin),PAGE_W-MARGIN_X-5,heroY+20,{align:'right'});
  doc.setFont('helvetica','normal').setFontSize(7.2).setTextColor(203,213,225);
  doc.text('sobre os recebimentos',PAGE_W-MARGIN_X-5,heroY+28,{align:'right'});

  const cardsEnd = drawKpiGrid(doc, 82, [
    {label:'Recebimentos',value:formatCurrency(received),detail:'Recebimentos efetivos no período',tone:'blue'},
    {label:provisionCents?'Desembolsos e provisões':'Desembolsos',value:formatCurrency(spent),detail:provisionCents?'Pago '+formatCurrency(paid)+' · Provisões '+formatCurrency(provisionCents/100):'Desembolsos efetivos no período',tone:'neutral'},
    {label:obra.contractMode==='variable'?'Contrato por medição':'Valor global do contrato',value:obra.contractMode==='variable'?'Sem valor global':formatCurrency(obra.contractValue),detail:obra.contractMode==='variable'?'Por medição':'Valor contratado',tone:'neutral'},
    {label:'Orçamento total',value:budget>0?formatCurrency(budget):'Sem orçamento',detail:budget>0?'Saldo '+formatSignedCurrency(budget-spent):'Sem comparação orçamentária',tone:'blue'}
  ]);
  const barsY = cardsEnd+10;
  let nextY = drawExecutiveUtilization(doc,barsY,'Uso dos recebimentos',received,spent,'Resultado financeiro');
  if(budget>0) nextY = drawExecutiveUtilization(doc,nextY,'Execução do orçamento',budget,spent,'Saldo do orçamento');
  drawExecutiveCostChart(doc,nextY+2,numericRows);
  const overruns = numericRows.filter(row=>row.budgetCents>0 && row.spentCents>row.budgetCents);
  const withoutBudget = numericRows.filter(row=>row.budgetCents<=0 && row.spentCents>0);
  const alerts = [
    {label:'Excesso sobre o orçamento',amount:overruns.reduce((sum,row)=>sum+row.spentCents-row.budgetCents,0),count:overruns.length},
    {label:'Desembolso sem orçamento',amount:withoutBudget.reduce((sum,row)=>sum+row.spentCents,0),count:withoutBudget.length},
  ];
  // Visible monetary deviations from every nature, not only the five in the chart.
  if(budget>0) alerts.forEach((alert,i)=>{
    const x = MARGIN_X+i*(CONTENT_W/2+2), w = CONTENT_W/2-2, yy=264;
    doc.setFillColor(...(alert.amount>0?PALETTE.roseBg:PALETTE.slate50));
    doc.roundedRect(x,yy,w,13,1.5,1.5,'F');
    doc.setFont('helvetica','bold').setFontSize(7.1).setTextColor(...PALETTE.slate700);
    doc.text(alert.label,x+3,yy+4.6);
    doc.setFontSize(10).setTextColor(...(alert.amount>0?PALETTE.rose:PALETTE.navy));
    doc.text(normalizePdfText(formatCurrency(alert.amount/100)),x+3,yy+10.3);
    doc.setFont('helvetica','normal').setFontSize(7).setTextColor(...PALETTE.slate500);
    doc.text(alert.count+' '+(alert.count===1?'natureza':'naturezas'),x+w-3,yy+10.3,{align:'right'});
  });

  // Page 2: gross and net measurement amounts are separate; a retention is
  // never automatically considered an open receivable or a new cost.
  doc.addPage('a4','portrait');
  let y = header('Medições e recebimentos');
  const orderedMeasurements = [...measurements].sort((a,b)=>a.date.localeCompare(b.date));
  const moneySum = (rows:typeof measurements,field:'measured'|'received') =>
    rows.reduce((sum,row)=>sum+Math.round((row[field]??0)*100),0)/100;
  const settled = orderedMeasurements.filter(row=>row.status==='Já paga');
  const comparable = settled.filter(row=>row.measured!==null);
  const advances = orderedMeasurements.filter(row=>row.status===ADVANCE);
  const pending = orderedMeasurements.filter(row=>row.status!=='Já paga' && row.status!==ADVANCE);
  const measuredTotal=moneySum(orderedMeasurements,'measured');
  const paidDifference=moneySum(comparable,'measured')-moneySum(comparable,'received');

  const partialReceived=moneySum(pending,'received');
  y = drawKpiGrid(doc,y,[
    {label:'Recebimentos',value:formatCurrency(received),detail:advances.length?'Inclui '+formatCurrency(moneySum(advances,'received'))+' em adiantamentos':settled.length+' recebimentos integrais',tone:'blue'},
    {label:report.cashReport?'A receber':'Medições em aberto / previstas',value:report.cashReport?formatCurrency(pending.reduce((sum,row)=>sum+Number(measurementBalance(row)||0),0)):pending.some(row=>row.measured!==null)?formatCurrency(moneySum(pending,'measured')):'—',detail:pending.length+' '+(pending.length===1?'medição não quitada':'medições não quitadas')+(report.cashReport?' · valor líquido':' · bruto por competência'),tone:'neutral'},
    ...(partialReceived!==0 ? [
      {label:'Recebimentos parciais',value:formatCurrency(partialReceived),detail:'Medições ainda não quitadas',tone:'neutral' as const},
      {label:'Total recebido no período',value:formatCurrency(received),detail:'Inclui recebimentos parciais e adiantamentos',tone:'blue' as const},
    ] : []),
  ]);
  doc.setFont('helvetica','normal').setFontSize(8.1).setTextColor(...PALETTE.slate700);
  const differenceText = !report.cashReport && comparable.length ? 'Diferença bruto menos recebido nas medições pagas comparáveis: '+formatCurrency(paidDifference)+'. ' : '';
  const noteLines = doc.splitTextToSize(normalizePdfText(differenceText+(advances.length?advances.map(a=>a.document+' — '+ADVANCE).join(' · ')+'. O adiantamento entra no caixa sem quitar a medição. ':'')+'A diferença entre os valores medido e recebido pode incluir retenções e descontos.'),CONTENT_W);
  doc.text(noteLines,MARGIN_X,y+4);
  y=drawSectionHeading(doc,y+8+noteLines.length*3.5,'Detalhamento das medições','Valores em R$ · Data da baixa ou referência registrada.');
  const body = orderedMeasurements.length ? orderedMeasurements.map(row=>[
      row.document || row.description,formatDateBR(row.date),
      row.measured===null?'—':formatCurrency(row.measured),formatCurrency(row.received),
      row.measured===null?'—':formatSignedCurrency((Math.round(row.measured*100)-Math.round(row.received*100))/100),
      row.status==='Já paga'?'Recebido':row.status,
    ]) : [['Sem medições no período','—','—','—','—','—']];
  const known = orderedMeasurements.some(row=>row.measured!==null);
  autoTable(doc,{
    startY:y, margin:{top:18,left:MARGIN_X,right:MARGIN_X,bottom:18},
    head:[['NF / medição','Data','Valor medido','Recebimentos','Diferença','Status']],
    body:body.map(row=>row.map(normalizePdfText)),
    foot:orderedMeasurements.length?[['Total das linhas','',known?formatCurrency(measuredTotal):'—',formatCurrency(moneySum(orderedMeasurements,'received')),'','']]:undefined,
    showFoot:'lastPage',showHead:'everyPage',rowPageBreak:'avoid',theme:'striped',
    styles:{font:'helvetica',fontSize:7.6,cellPadding:2.1,overflow:'linebreak',valign:'middle'},
    headStyles:{fillColor:PALETTE.navy,fontSize:7.5,textColor:255},
    footStyles:{fillColor:PALETTE.navy,textColor:255,fontStyle:'bold'},
    columnStyles:{0:{cellWidth:33},1:{cellWidth:23},2:{halign:'right'},3:{halign:'right',fontStyle:'bold'},4:{halign:'right'},5:{cellWidth:advances.length?34:20}},
    didParseCell:({section,column,cell,row})=>{
      if([2,3,4].includes(column.index)) cell.styles.halign='right';
      if(section!=='body')return;
      if(column.index===3) cell.styles.textColor=PALETTE.blue;
      if(column.index===5){
        cell.styles.fontStyle='bold';
        cell.styles.textColor=body[row.index]?.[5]==='Recebido'?PALETTE.emerald:PALETTE.slate700;
      }
    },
  });
  drawMonthlyPerformance(doc, report, monthlySeries, header);
  drawMeasuredCash(doc,obra);
  if (budget > 0 || numericRows.some(row=>row.budgetCents>0)) drawDetailedBudget(doc, report, visibleBudget);
  drawMonthlyLaborComposition(doc, report, accruals, numericRows);
  drawObraAuditNotes(doc, report);
  applyPageFooters(doc, 'Controladoria Projetele · '+obra.code);
  return doc;
}

export async function createObraReportPdf(params: ObraReportOptions) {
  const report = await loadObraReport(params);
  const filename = sanitizePdfFilename(`${report.obra.code}-relatorio-executivo`);
  const db = await planningClient();
  const revisions = await db.from('obra_controle_orcamentario').select('*').eq('obra_id', report.obra.id);
  if (revisions.error) throw new Error('Não foi possível consultar as revisões do orçamento. ' + revisions.error.message);
  let accruals: BudgetAccrual[] = [];
  if (!report.cashReport && report.obra.id === 'obra-17b2805f') {
    const result = await db.from('obra_provisoes_conciliadas')
      .select('data_ferias,data_decimo,pago_ferias,pago_decimo,baixa,vinc_ferias,vinc_decimo,documento,origem,liquido,mes,competencia,natureza,ferias,decimo,item_ferias,item_decimo')
      .eq('obra_id', report.obra.id).gte('competencia','2025-09-01').lte('competencia','2026-09-30');
    if (result.error || !result.data || new Set(result.data.map(r => r.competencia)).size !== 13)
      throw new Error('Provisões incompletas. Verifique as 13 competências da folha antes de exportar.');
    accruals = result.data.map(r => {
      const pagoAte=(data:string|null,valor:number)=>data&&(!report.range.to||data<=report.range.to)?Math.round(Number(valor)*100):0;
      return {...r, feriasOriginal: Number(r.ferias || 0), decimoOriginal: Number(r.decimo || 0),
        ferias:Math.max(0,Math.round(Number(r.ferias)*100)-pagoAte(r.baixa,r.vinc_ferias)-pagoAte(r.data_ferias,r.pago_ferias))/100,
        decimo:Math.max(0,Math.round(Number(r.decimo)*100)-pagoAte(r.baixa,r.vinc_decimo)-pagoAte(r.data_decimo,r.pago_decimo))/100};
    });
  }
  return { filename, blob: buildExecutiveObraPdf(report, report.cashReport&&report.annualYear!=='all'?[]:revisions.data ?? [], accruals, params.visibleBudget, params.visibleMonthly).output('blob') };
}

export async function buildObraReportWorkbook(report: ObraReport) {
  const { default: ExcelJS } = await import('exceljs');
  const { categories, measurements, imported, manual, settledIds } = report;
  const workbook = new ExcelJS.Workbook();
  const addSheet = (name: string, headers: string[], rows: (string | number | null)[][], currencyColumns: number[]) => {
    const sheet = workbook.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1 }] });
    sheet.addRow(headers);
    sheet.addRows(rows);
    sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: Math.max(1, sheet.rowCount), column: headers.length } };
    sheet.getRow(1).font = { bold: true };
    headers.forEach((label, index) => {
      sheet.getColumn(index + 1).width = Math.max(18, label.length + 2);
    });
    currencyColumns.forEach(column => {
      sheet.getColumn(column).numFmt = '"R$" #,##0.00;[Red]-"R$" #,##0.00';
    });
  };
  addSheet('Lançamentos', [
    'Data de baixa', 'Fornecedor', 'Cliente', 'Plano financeiro', 'Crédito (R$)', 'Débito (R$)',
    'Documento', 'Vencimento', 'Natureza', 'Origem', 'Situação', 'Data do registro', 'Valor cadastrado (R$)',
  ], [
    ...imported.map(row => [
      formatDateBR(row.data_baixa), Number(row.debito) ? row.contraparte : '', Number(row.credito) ? row.contraparte : '',
      [row.codigo_plano, row.plano_financeiro].filter(Boolean).join(' - '), Number(row.credito), Number(row.debito),
      row.documento, row.vencimento ? formatDateBR(row.vencimento) : '',
      Number(row.debito) ? resolveImportedCostNature(report.obra, row) : row.categoria_controladoria ?? '',
      'Importação financeira', 'Pago', '', null,
    ]),
    ...manual.map(row => {
      const cash = settledIds.has(row.id) && row.type !== 'custo_previsto';
      return [
        cash?formatDateBR(cashDate(row)):'', row.type === 'receita' ? '' : row.supplierOrClient,
        row.type === 'receita' ? row.supplierOrClient : '', row.description,
        row.type === 'receita' && cash ? row.receivedAmount ?? row.amount : null,
        row.type === 'custo_realizado' && cash ? row.amount : null,
        row.documentNumber, row.dueDate?formatDateBR(row.dueDate):'', row.costCategory ?? '', 'Cadastro manual', row.status, formatDateBR(row.date), row.amount,
      ];
    }),
  ], [5, 6, 13]);
  addSheet('Medições', ['Data do registro ou baixa', 'Descrição', 'Documento', 'Situação', 'Valor medido (R$)', 'Valor recebido (R$)', 'A receber (R$)', 'Vencimento', 'Diferença medido − recebido (R$)'],
    measurements.map(row => [formatDateBR(row.date), row.description, row.document, row.status,
      row.measured, row.received, row.status === 'Em aberto' ? measurementBalance(row) : null,
      row.due ? formatDateBR(row.due) : '',
      row.measured === null ? null : (Math.round(row.measured * 100) - Math.round(row.received * 100)) / 100]), [5, 6, 7, 9]);
  addSheet('Orçamento por natureza', ['Natureza', 'Orçado (R$)', 'Gasto (R$)', 'Diferença (R$)'],
    categories.map(row => [row.category, row.previsto, row.realizado, row.previsto - row.realizado]), [2, 3, 4]);
  return workbook;
}

export async function exportObraReportToExcel(params: ObraReportOptions): Promise<void> {
  const report = await loadObraReport(params);
  const workbook = await buildObraReportWorkbook(report);
  const buffer = await workbook.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([buffer as ArrayBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  }));
  const link = document.createElement('a');
  link.href = url;
  link.download = sanitizePdfFilename(`${report.obra.code}-relatorio-completo`).replace(/\.pdf$/, '.xlsx');
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Generates and downloads a consolidated A4 PDF report for PortfolioDashboard or ExpenseReportsView,
 * including Recharts multi-obra comparison charts and analytical tables.
 */
export async function exportConsolidatedReportToPdf(params: {
  obras: Obra[];
  filter?: ExpenseReportFilter;
  customCategories?: string[];
  scopeLabel?: string;
  chartTargets?: PdfChartTarget[];
}): Promise<string> {
  const {
    obras,
    filter = {},
    customCategories = [],
    scopeLabel,
    chartTargets = [],
  } = params;
  const model = buildConsolidatedPdfReportModel(
    obras,
    filter,
    customCategories,
    scopeLabel
  );
  const charts = await captureChartImages(chartTargets);

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  }) as JsPdfWithAutoTable;

  let y = drawExecutiveHeaderBanner(doc, {
    eyebrow: 'Controladoria Projetele · Controladoria Executiva',
    title: model.title,
    subtitle: `${model.subtitle} · Escopo: ${model.scopeLabel}`,
    badge: `${model.report.totalObras} ${model.report.totalObras === 1 ? 'obra' : 'obras'}`,
    emittedAtLabel: model.emittedAtLabel,
  });

  y = drawSectionHeading(
    doc,
    y,
    'Indicadores Consolidados',
    'Recebimentos, desembolsos e resultado financeiro das obras selecionadas.'
  );
  y = drawKpiGrid(doc, y, model.kpis);
  y = drawCashflowStrip(doc, y, model.cashflowStrip);

  y = drawChartCards(
    doc,
    y,
    charts,
    'Gráficos Analíticos do Painel',
    'Curvas S, comparativos entre obras (Recharts) e distribuição por natureza.'
  );

  if (model.obraRows.length > 0) {
    y = drawSectionHeading(
      doc,
      y + 2,
      'Consolidado por Obra e Centro de Custo Único',
      'Desempenho financeiro de cada obra no escopo selecionado.'
    );
    autoTable(doc, {
      startY: y,
      margin: { left: MARGIN_X, right: MARGIN_X, bottom: 18 },
      head: [
        [
          'Obra / CC Único',
          'Contrato',
          'Valor Previsto',
          'Desembolsos',
          'Saldo Prev.',
          'Resultado financeiro',
          'Situação',
        ],
      ],
      body: model.obraRows.map((r) => [
        normalizePdfText(`${r.obraLabel}\n${r.ccLabel}`),
        normalizePdfText(r.contrato),
        normalizePdfText(r.previsto),
        normalizePdfText(r.realizado),
        normalizePdfText(r.desvio),
        normalizePdfText(r.resultado),
        normalizePdfText(r.situacao),
      ]),
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 7.3,
        cellPadding: 2.1,
        textColor: PALETTE.navy,
        lineColor: PALETTE.slate200,
        lineWidth: 0.2,
      },
      headStyles: {
        fillColor: PALETTE.navy,
        textColor: PALETTE.white,
        fontStyle: 'bold',
        fontSize: 7.3,
      },
      columnStyles: {
        1: { halign: 'right' },
        2: { halign: 'right' },
        3: { halign: 'right' },
        4: { halign: 'right' },
        5: { halign: 'right' },
        6: { cellWidth: 20 },
      },
    });
    y = getFinalY(doc, y + 20) + 6;
  }

  if (model.categoryRows.length > 0) {
    y = drawSectionHeading(
      doc,
      y,
      'Desembolsos por natureza',
      'Totais previstos, realizados, pagos, pendentes e participação.'
    );
    autoTable(doc, {
      startY: y,
      margin: { left: MARGIN_X, right: MARGIN_X, bottom: 18 },
      head: [
        [
          'Natureza',
          'Itens',
          'Previsto',
          'Desembolsos',
          'Pago',
          'Pendente',
          'Part.',
        ],
      ],
      body: model.categoryRows.map((c) => [
        normalizePdfText(c.category),
        String(c.itens),
        normalizePdfText(c.previsto),
        normalizePdfText(c.realizado),
        normalizePdfText(c.pago),
        normalizePdfText(c.pendente),
        normalizePdfText(c.part),
      ]),
      theme: 'striped',
      styles: {
        font: 'helvetica',
        fontSize: 7.4,
        cellPadding: 2,
        textColor: PALETTE.navy,
        lineColor: PALETTE.slate200,
        lineWidth: 0.15,
      },
      headStyles: {
        fillColor: PALETTE.navy,
        textColor: PALETTE.white,
        fontStyle: 'bold',
        fontSize: 7.3,
      },
      alternateRowStyles: { fillColor: PALETTE.slate50 },
      columnStyles: {
        1: { halign: 'right', cellWidth: 12 },
        2: { halign: 'right' },
        3: { halign: 'right' },
        4: { halign: 'right' },
        5: { halign: 'right' },
        6: { halign: 'right', cellWidth: 15 },
      },
    });
    y = getFinalY(doc, y + 20) + 6;
  }

  if (model.supplierRows.length > 0) {
    y = drawSectionHeading(
      doc,
      y,
      'Curva ABC de Fornecedores / Credores',
      'Principais fornecedores ordenados por volume de desembolsos.'
    );
    autoTable(doc, {
      startY: y,
      margin: { left: MARGIN_X, right: MARGIN_X, bottom: 18 },
      head: [['Fornecedor / Credor', 'Itens', 'Desembolsos', 'Pago', 'Pendente', 'Part.']],
      body: model.supplierRows.map((s) => [
        normalizePdfText(s.supplier),
        String(s.itens),
        normalizePdfText(s.realizado),
        normalizePdfText(s.pago),
        normalizePdfText(s.pendente),
        normalizePdfText(s.part),
      ]),
      theme: 'striped',
      styles: {
        font: 'helvetica',
        fontSize: 7.4,
        cellPadding: 2,
        textColor: PALETTE.navy,
        lineColor: PALETTE.slate200,
        lineWidth: 0.15,
      },
      headStyles: {
        fillColor: PALETTE.navy,
        textColor: PALETTE.white,
        fontStyle: 'bold',
        fontSize: 7.3,
      },
      alternateRowStyles: { fillColor: PALETTE.slate50 },
      columnStyles: {
        1: { halign: 'right', cellWidth: 12 },
        2: { halign: 'right' },
        3: { halign: 'right' },
        4: { halign: 'right' },
        5: { halign: 'right', cellWidth: 15 },
      },
    });
  }

  for (const obra of obras) drawMeasuredCash(doc,obra,filter);
  applyPageFooters(
    doc,
    `Controladoria Projetele · Relatório Gerencial — ${model.scopeLabel}`
  );

  doc.save(model.filename);
  return model.filename;
}

