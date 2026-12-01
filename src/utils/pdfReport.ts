import { obraFromCash, type CashRow } from './cashProjection';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { classifyDreCost, dreCostGroups, planningClient } from '../components/ManagementView';
import type {
  CategoryCostSummary,
  CentroCustoSituacao,
  CostTimelinePoint,
  ExpenseReportData,
  ExpenseReportFilter,
  Obra,
  ResultadoStatus,
} from '../types/construction';
import {
  computeCategoryBreakdown,
  computeExpenseReport,
  computeObraCostTimeline,
  computeObraSummary,
  formatCurrency,
  formatDateBR,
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
  if (status === 'lucro') return 'Lucro';
  if (status === 'prejuizo') return 'Prejuízo';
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
      label: 'Valor Global do Contrato',
      value: formatCurrency(summary.receitaContratada),
      detail: `${cashBasis ? 'Recebido' : 'Medido'}: ${formatCurrency(summary.receitaMedida)} (${formatPercent(summary.percentualMedido)})`,
      tone: 'neutral',
    },
    {
      label: 'Valor Previsto',
      value: formatCurrency(summary.totalPrevisto),
      detail: `Margem prev.: ${formatSignedCurrency(summary.resultadoPrevisto)} (${formatPercent(summary.margemPrevistaPercent)})`,
      tone: margemPrevistaPositiva ? 'blue' : 'rose',
    },
    {
      label: 'Valor Gasto',
      value: formatCurrency(summary.totalRealizado),
      detail: `Saldo prev.: ${formatSignedCurrency(summary.desvioOrcamentario)} (${formatPercent(summary.percentualOrcamentoConsumido)} exec.)`,
      tone: gastoOverBudget ? 'rose' : 'neutral',
    },
    {
      label: cashBasis ? 'Resultado em caixa (Recebido - Pago)' : `Apuração (Contrato - Gasto) · ${getResultadoLabel(summary.statusResultado)}`,
      value: formatSignedCurrency(cashBasis ? saldoCaixaReal : summary.resultadoRealizado),
      detail: cashBasis
        ? `Margem de caixa: ${receitaRecebida > 0 ? formatPercent(saldoCaixaReal / receitaRecebida * 100) : '—'}`
        : `Margem real: ${formatPercent(summary.margemRealizadaPercent)} · Caixa: ${formatSignedCurrency(saldoCaixaReal)}`,
      tone: (cashBasis ? saldoCaixaReal : summary.resultadoRealizado) > 0 ? 'emerald' : (cashBasis ? saldoCaixaReal : summary.resultadoRealizado) < 0 ? 'rose' : 'neutral',
    },
  ];

  const cashflowStrip = [
    { label: 'Receita Recebida', value: formatCurrency(receitaRecebida) },
    { label: 'Receita a Receber', value: formatCurrency(receitaAReceber) },
    { label: 'Gasto Quitado', value: formatCurrency(totalPago) },
    { label: 'Gasto a Pagar', value: formatCurrency(totalPendente) },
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
        ? 'Valor Gasto'
        : 'Receita / Med.';
    const ccAndCategory = cc
      ? `${cc.code} · ${entry.costCategory || cc.category}`
      : 'Receita da Obra';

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

  const filenameBase = singleObra
    ? `${singleObra.code}-relatorio-gerencial`
    : 'relatorio-consolidado-obras';

  const resolvedScopeLabel =
    scopeLabel ||
    (singleObra
      ? `${singleObra.code} - ${singleObra.name} (${singleObra.client})`
      : `${report.totalObras} ${report.totalObras === 1 ? 'obra' : 'obras'} no escopo consolidado`);

  const kpis: ObraPdfKpiBlock[] = [
    {
      label: 'Valor Global do Contrato',
      value: formatCurrency(report.receitaContratadaTotal),
      detail: `Medido: ${formatCurrency(report.receitaMedidaTotal)}`,
      tone: 'neutral',
    },
    {
      label: 'Valor Previsto',
      value: formatCurrency(report.previstoTotal),
      detail: `Margem prev.: ${formatSignedCurrency(report.resultadoPrevistoTotal)}`,
      tone: report.resultadoPrevistoTotal >= -0.005 ? 'blue' : 'rose',
    },
    {
      label: 'Valor Gasto',
      value: formatCurrency(report.realizadoTotal),
      detail: `Saldo prev.: ${formatSignedCurrency(report.desvioTotal)} (${formatPercent(report.percentualExecutado)})`,
      tone: report.desvioTotal < -0.005 ? 'rose' : 'neutral',
    },
    {
      label: `Apuração (Contrato - Gasto) · ${getResultadoLabel(report.statusResultadoTotal)}`,
      value: formatSignedCurrency(report.resultadoRealizadoTotal),
      detail: `Margem real: ${formatPercent(report.margemRealizadaPercent)}`,
      tone:
        report.statusResultadoTotal === 'lucro'
          ? 'emerald'
          : report.statusResultadoTotal === 'prejuizo'
          ? 'rose'
          : 'neutral',
    },
  ];

  const cashflowStrip = [
    { label: 'Receita Recebida', value: formatCurrency(report.receitaRecebidaTotal) },
    { label: 'Receita a Receber', value: formatCurrency(report.receitaAReceberTotal) },
    { label: 'Gasto Quitado', value: formatCurrency(report.pagoTotal) },
    { label: 'Gasto a Pagar', value: formatCurrency(report.pendenteTotal) },
    { label: 'Caixa Real', value: formatSignedCurrency(report.saldoCaixaReal) },
  ];

  return {
    filename: sanitizePdfFilename(filenameBase, 'relatorio-consolidado'),
    emittedAtLabel: formatEmittedAtBR(emittedAt),
    title: singleObra
      ? `Relatório Gerencial: ${singleObra.code} - ${singleObra.name}`
      : 'Relatório Executivo Consolidado de Obras',
    subtitle: 'Custos Previstos vs. Realizados, Receitas e Apuração Financeira',
    scopeLabel: resolvedScopeLabel,
    report,
    kpis,
    cashflowStrip,
    obraRows: report.byObra.map((row) => ({
      obraLabel: `${row.obraCode} - ${row.obraName}`,
      ccLabel: `${row.ccCode} · ${row.ccName}`,
      contrato: formatCurrency(row.receitaContratada),
      medido: formatCurrency(row.receitaMedida),
      previsto: formatCurrency(row.previstoTotal),
      realizado: formatCurrency(row.realizadoTotal),
      desvio: formatSignedCurrency(row.desvio),
      resultado: `${getResultadoLabel(row.statusResultado)} ${formatSignedCurrency(row.resultadoRealizado)}`,
      situacao: getSituacaoLabel(row.situacao),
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
        desvio: c.previsto > 0 ? formatSignedCurrency(c.desvio) : '-',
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
      tipo: item.type === 'custo_previsto' ? 'Previsto' : 'Gasto',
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
  const titleLines = doc.splitTextToSize(
    normalizePdfText(params.title),
    CONTENT_W - 46
  );
  doc.text(titleLines[0] || '', MARGIN_X, 18.5);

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
  const y = ensureSpace(doc, startY, 44);
  const gap = 4;
  const cardW = (CONTENT_W - gap) / 2;
  const cardH = 19.5;

  kpis.slice(0, 4).forEach((kpi, idx) => {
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

  return y + cardH * 2 + gap + 4;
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
export async function exportObraReportToPdf(params: {
  obra: Obra;
  fullObra?: Obra;
  expectedImportedCount?: number;
  customCategories?: string[];
  chartTargets?: PdfChartTarget[];
}): Promise<string> {
  const { obra, customCategories = [], chartTargets = [] } = params;
  const full = params.fullObra ?? obra;
  const db = await planningClient();
  const imported: CashRow[] = [];
  let expectedRows: number | null = null;
  for (let offset = 0; ; offset += 500) {
    const result = await db.from('obra_movimentacoes_financeiras').select('*', { count: offset === 0 ? 'exact' : undefined })
      .eq('obra_id', full.id).order('id').range(offset, offset + 499);
    if (result.error) throw new Error('Não foi possível carregar os lançamentos financeiros para o PDF: ' + result.error.message);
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
  const cashBasis = imported.length > 0;
  const reportObra = cashBasis ? obraFromCash(full, imported) : obra;
  const model = buildObraPdfReportModel(reportObra, customCategories, new Date(), cashBasis, cashBasis ? full : obra);
  const charts = cashBasis ? [] : await captureChartImages(chartTargets);

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  }) as JsPdfWithAutoTable;

  let y = drawExecutiveHeaderBanner(doc, {
    eyebrow: 'Controladoria Projetele · Relatório Executivo da Obra',
    title: `${model.obraCode} - ${model.obraName}`,
    subtitle: `Cliente: ${model.client} · Local: ${model.location} · Gestor: ${model.manager}`,
    badge: `Situação: ${model.status}`,
    emittedAtLabel: model.emittedAtLabel,
  });

  // Obra metadata box
  doc.setFillColor(...PALETTE.slate50);
  doc.setDrawColor(...PALETTE.slate200);
  doc.setLineWidth(0.3);
  const scopeLines = model.scope
    ? doc.splitTextToSize(normalizePdfText(`Escopo: ${model.scope}`), CONTENT_W - 7)
    : [];
  const metaH = scopeLines.length > 0 ? 13 + scopeLines.length * 3.6 : 12;
  doc.roundedRect(MARGIN_X, y, CONTENT_W, metaH, 1.8, 1.8, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.8);
  doc.setTextColor(...PALETTE.slate700);
  doc.text(normalizePdfText(`Prazo: ${model.scheduleLabel}`), MARGIN_X + 3.5, y + 5.2);
  doc.text(
    normalizePdfText(`Centro de Custo Único: ${model.primaryCcLabel}`),
    MARGIN_X + 3.5,
    y + 9.4
  );

  if (scopeLines.length > 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.4);
    doc.setTextColor(...PALETTE.slate500);
    doc.text(scopeLines, MARGIN_X + 3.5, y + 13.6);
  }

  y += metaH + 5;

  // Executive KPIs + Cashflow Strip
  y = drawSectionHeading(
    doc,
    y,
    'Resumo Financeiro e Apuração da Obra',
    cashBasis ? /*count*/ `${imported.length} movimentos importados. Recebimentos e pagamentos por data de baixa.` : 'Valor Global do Contrato inalterado por custos; comparação direta entre Valor Previsto e Valor Gasto.'
  );
  y = drawKpiGrid(doc, y, model.kpis);
  y = drawCashflowStrip(doc, y, model.cashflowStrip);

  // Embedded Recharts & Interactive Charts
  y = drawChartCards(
    doc,
    y,
    charts,
    'Gráficos de Evolução, Natureza e Faturamento',
    'Visualizações extraídas diretamente do painel gerencial da obra.'
  );

  // Cost Centers Table
  if (model.costCenters.length > 0) {
    y = drawSectionHeading(
      doc,
      y + 2,
      'Centro de Custo Único da Obra',
      'Consolidado de Valor Previsto, Valor Gasto, Saldo e percentual executado.'
    );
    autoTable(doc, {
      startY: y,
      margin: { left: MARGIN_X, right: MARGIN_X, bottom: 18 },
      head: [
        [
          'Código',
          'Centro de Custo / Categoria',
          'Valor Previsto',
          'Valor Gasto',
          'Saldo',
          '% Exec.',
          'Situação',
        ],
      ],
      body: model.costCenters.map((cc) => [
        normalizePdfText(cc.code),
        normalizePdfText(`${cc.name}\n${cc.category}`),
        normalizePdfText(cc.previstoFormatted),
        normalizePdfText(cc.realizadoFormatted),
        normalizePdfText(cc.desvioFormatted),
        normalizePdfText(cc.percentualFormatted),
        normalizePdfText(cc.situacaoLabel),
      ]),
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 7.8,
        cellPadding: 2.3,
        textColor: PALETTE.navy,
        lineColor: PALETTE.slate200,
        lineWidth: 0.2,
      },
      headStyles: {
        fillColor: PALETTE.navy,
        textColor: PALETTE.white,
        fontStyle: 'bold',
        fontSize: 7.6,
      },
      columnStyles: {
        0: { cellWidth: 24 },
        2: { halign: 'right' },
        3: { halign: 'right' },
        4: { halign: 'right' },
        5: { halign: 'right', cellWidth: 16 },
        6: { cellWidth: 22 },
      },
    });
    y = getFinalY(doc, y + 20) + 6;
  }

  // Category Breakdown Table
  if (model.categories.length > 0) {
    y = drawSectionHeading(
      doc,
      y,
      'Composição de Custos por Natureza',
      'Distribuição do Valor Previsto e do Valor Gasto entre as naturezas de custo.'
    );
    autoTable(doc, {
      startY: y,
      margin: { left: MARGIN_X, right: MARGIN_X, bottom: 18 },
      head: [
        [
          'Natureza / Categoria',
          'Valor Previsto',
          'Valor Gasto',
          'Saldo (Prev. - Gasto)',
          'Part. (%)',
        ],
      ],
      body: model.categories.map((c) => [
        normalizePdfText(c.category),
        normalizePdfText(c.previstoFormatted),
        normalizePdfText(c.realizadoFormatted),
        normalizePdfText(c.desvioFormatted),
        normalizePdfText(c.participacaoFormatted),
      ]),
      theme: 'striped',
      styles: {
        font: 'helvetica',
        fontSize: 7.8,
        cellPadding: 2.2,
        textColor: PALETTE.navy,
        lineColor: PALETTE.slate200,
        lineWidth: 0.15,
      },
      headStyles: {
        fillColor: PALETTE.navy,
        textColor: PALETTE.white,
        fontStyle: 'bold',
        fontSize: 7.6,
      },
      alternateRowStyles: { fillColor: PALETTE.slate50 },
      columnStyles: {
        1: { halign: 'right' },
        2: { halign: 'right' },
        3: { halign: 'right' },
        4: { halign: 'right', cellWidth: 18 },
      },
    });
    y = getFinalY(doc, y + 20) + 6;
  }

  // Ledger Entries Table
  if (model.ledgerRows.length > 0) {
    y = drawSectionHeading(
      doc,
      y,
      `Extrato de Lançamentos (${model.ledgerRows.length} registros)`,
      'Histórico cronológico de Valor Previsto, Valor Gasto e Receitas / Medições.'
    );
    autoTable(doc, {
      startY: y,
      margin: { left: MARGIN_X, right: MARGIN_X, bottom: 18 },
      head: [
        [
          'Data',
          'Tipo',
          'Natureza',
          'Discriminação / Fornecedor',
          'Qtd.',
          'Status',
          'Previsto',
          'Gasto / Rec.',
        ],
      ],
      body: model.ledgerRows.map((row) => [
        normalizePdfText(row.dateBR),
        normalizePdfText(row.tipoLabel),
        normalizePdfText(row.ccAndCategory),
        normalizePdfText(`${row.description}\n${row.supplierAndDoc}`),
        normalizePdfText(row.quantityLabel),
        normalizePdfText(row.status),
        normalizePdfText(row.previstoFormatted),
        normalizePdfText(row.realizadoOrReceitaFormatted),
      ]),
      foot: [
        [
          'Total',
          '',
          '',
          normalizePdfText(
            `Receitas: ${model.totals.receitaTotalFormatted} (${model.ledgerRows.length} itens)`
          ),
          '',
          '',
          normalizePdfText(model.totals.previstoTotalFormatted),
          normalizePdfText(model.totals.realizadoTotalFormatted),
        ],
      ],
      theme: 'striped',
      styles: {
        font: 'helvetica',
        fontSize: 7.1,
        cellPadding: 2,
        textColor: PALETTE.navy,
        lineColor: PALETTE.slate200,
        lineWidth: 0.15,
        overflow: 'linebreak',
      },
      headStyles: {
        fillColor: PALETTE.navy,
        textColor: PALETTE.white,
        fontStyle: 'bold',
        fontSize: 7.2,
      },
      footStyles: {
        fillColor: [241, 245, 249],
        textColor: PALETTE.navy,
        fontStyle: 'bold',
        fontSize: 7.3,
      },
      alternateRowStyles: { fillColor: PALETTE.slate50 },
      columnStyles: {
        0: { cellWidth: 18 },
        1: { cellWidth: 20 },
        2: { cellWidth: 25 },
        4: { halign: 'right', cellWidth: 15 },
        5: { cellWidth: 15 },
        6: { halign: 'right', cellWidth: 22 },
        7: { halign: 'right', cellWidth: 23 },
      },
    });
  }

  // Full-contract planning and DRE, independent of the selected chart period.
  const [stagesResult, monthlyResult] = await Promise.all([
    db.from('obra_cronograma_etapas').select('*').eq('obra_id',full.id).order('planned_date'),
    db.from('obra_cronograma_mensal').select('*').eq('obra_id',full.id).order('month'),
  ]);
  if (stagesResult.error || monthlyResult.error) throw new Error('Não foi possível incluir o cronograma no PDF. Verifique as migrações do Supabase.');
  const stages = stagesResult.data ?? [];
  const stageMonths = new Set(stages.map(t=>String(t.planned_date).slice(0,7)));
  const legacy = (monthlyResult.data ?? []).filter(t=>!stageMonths.has(String(t.month).slice(0,7)));
  const planned = [...stages.map(t=>({description:String(t.activity),date:String(t.planned_date),revenue:Number(t.planned_revenue),cost:Number(t.planned_cost),physical:Number(t.physical_percent)})),...legacy.map(t=>({description:'Planejamento mensal',date:String(t.month),revenue:Number(t.revenue),cost:Number(t.cost),physical:Number(t.physical)}))].sort((a,b)=>a.date.localeCompare(b.date));
  const total = (values:number[])=>values.reduce((a,b)=>a+b,0);
  const table = (head:string[],body:string[][],foot?:string[][]) => {
    autoTable(doc,{startY:y,margin:{left:MARGIN_X,right:MARGIN_X,bottom:18},head:[head],body:body.map(row=>row.map(normalizePdfText)),foot,theme:'striped',styles:{font:'helvetica',fontSize:8,cellPadding:2.2},headStyles:{fillColor:PALETTE.navy,textColor:PALETTE.white},footStyles:{fillColor:PALETTE.slate50,textColor:PALETTE.navy,fontStyle:'bold'}});
    y=getFinalY(doc,y+20)+6;
  };
  if (cashBasis) {
    doc.addPage(); y=20;
    y=drawSectionHeading(doc,y,'Fechamento mensal de caixa','Recebimentos, pagamentos e saldo por mês de baixa.');
    const byMonth = new Map<string, { credit:number; debit:number }>();
    for (const entry of reportObra.lancamentos) {
      if (entry.type === 'custo_previsto') continue;
      const month = entry.date.slice(0,7);
      const amounts = byMonth.get(month) ?? {credit:0,debit:0};
      if (entry.type === 'receita') amounts.credit += Math.round(entry.amount * 100);
      else amounts.debit += Math.round(entry.amount * 100);
      byMonth.set(month, amounts);
    }
    table(['Mês','Recebimentos','Pagamentos','Saldo'], [...byMonth].sort(([a],[b])=>a.localeCompare(b)).map(([month,a])=>[month,formatCurrency(a.credit/100),formatCurrency(a.debit/100),formatSignedCurrency((a.credit-a.debit)/100)]));
  }
  doc.addPage(); y=20;
  y=drawSectionHeading(doc,y,'Cronograma físico-financeiro','Etapas previstas de todo o contrato. Medições realizadas são apuradas por competência na tabela seguinte.');
  table(['Execução / atividade','Data prevista','Medição prevista','Custo previsto','Avanço (%)'],planned.length?planned.map(t=>[t.description,formatDateBR(t.date),formatCurrency(t.revenue),formatCurrency(t.cost),formatPercent(t.physical)]):[['Nenhuma etapa cadastrada','—','—','—','—']], [['Total','',formatCurrency(total(planned.map(t=>t.revenue))),formatCurrency(total(planned.map(t=>t.cost))),formatPercent(total(planned.map(t=>t.physical)))]]);
  const months=[...new Set([...planned.map(t=>t.date.slice(0,7)),...full.lancamentos.filter(e=>e.type!=='custo_previsto').map(e=>e.date.slice(0,7))])].sort();
  y=drawSectionHeading(doc,y,'Medições e recebimentos da obra','Boletins por competência e recebimentos por nota fiscal.');
  table(['Mês','Medição prev.','Medição real.','Desvio medição','Custo prev.','Gasto real.'],months.length ? months.map(m=>{const p=planned.filter(t=>t.date.startsWith(m));const e=full.lancamentos.filter(t=>t.date.startsWith(m));const rev=total(p.map(t=>t.revenue)),actual=total(e.filter(t=>t.type==='receita').map(t=>t.amount));return [m,p.length?formatCurrency(rev):'—',formatCurrency(actual),p.length?formatSignedCurrency(actual-rev):'—',p.length?formatCurrency(total(p.map(t=>t.cost))):'—',formatCurrency(total(e.filter(t=>t.type==='custo_realizado').map(t=>t.amount)))];}) : [['Sem medições cadastradas','—','—','—','—','—']]);
  if (cashBasis) {
    const receipts = imported.filter(row => Number(row.credito) !== 0)
      .sort((first, second) => first.data_baixa.localeCompare(second.data_baixa));
    if (receipts.length) {
      y=drawSectionHeading(doc,y,'Recebimentos por nota fiscal','Pagamentos recebidos por data de baixa. A competência da medição depende do boletim aprovado.');
      table(['Data de baixa','Contraparte','Nota fiscal / documento','Valor recebido'], receipts.map(row => [
        formatDateBR(row.data_baixa), row.contraparte || '—', row.documento || '—', formatCurrency(Number(row.credito)),
      ]), [['Total recebido na importação','','',formatCurrency(receipts.reduce((sum,row)=>sum+Math.round(Number(row.credito)*100),0)/100)]]);
    }
  }
  doc.addPage(); y=20;
  y=drawSectionHeading(
    doc, y,
    cashBasis ? 'DRE gerencial acumulada — regime de caixa' : 'DRE gerencial acumulada da obra',
    cashBasis ? 'Receitas recebidas e despesas pagas por data de baixa, classificadas por natureza.' : 'Receitas medidas e custos incorridos, agrupados por natureza de custo.'
  );
  const actualObra = cashBasis ? reportObra : full;
  const entries = actualObra.lancamentos.map(entry => ({
    ...entry,
    category: entry.costCategory || actualObra.costCenters.find(center => center.id === entry.costCenterId)?.category || 'Geral',
  }));
  const actualRevenue = total(entries.filter(entry => entry.type === 'receita').map(entry => entry.amount));
  const plannedRevenue = planned.length ? total(planned.map(item => item.revenue)) : full.contractValue;
  const budgetByCategory = computeCategoryBreakdown([full], customCategories);
  const costRows = dreCostGroups.map(group => ({
    name: '(-) ' + group,
    p: -total(budgetByCategory.filter(item => classifyDreCost(item.category) === group).map(item => item.previsto)),
    a: -total(entries.filter(entry => entry.type === 'custo_realizado' && classifyDreCost(entry.category) === group).map(entry => entry.amount)),
  }));
  const plannedCost = total(costRows.map(row => row.p));
  const actualCost = total(costRows.map(row => row.a));
  const resultP = plannedRevenue + plannedCost;
  const resultA = actualRevenue + actualCost;
  const dreRows = [
    {name: cashBasis ? 'Receita recebida' : 'Receita bruta', p: plannedRevenue, a: actualRevenue},
    ...costRows,
    {name: cashBasis ? 'Total dos pagamentos' : 'Total dos custos', p: plannedCost, a: actualCost},
    {name: cashBasis ? 'Resultado em caixa' : 'Resultado gerencial', p: resultP, a: resultA},
  ];
  table(
    ['Demonstrativo','Previsto','Realizado','Desvio favorável'],
    dreRows.map(row => [row.name, formatCurrency(row.p), formatCurrency(row.a), formatSignedCurrency(row.a - row.p)]),
    [[cashBasis ? 'Margem de caixa' : 'Margem gerencial', plannedRevenue > 0 ? formatPercent(resultP/plannedRevenue*100) : '—', actualRevenue > 0 ? formatPercent(resultA/actualRevenue*100) : '—','']]
  );

  applyPageFooters(
    doc,
    `Controladoria Projetele · Relatório Executivo — ${model.obraCode} (${model.obraName})`
  );

  doc.save(model.filename);
  return model.filename;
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
    'Visão executiva de contratos, custos previstos, custos realizados, receitas e margem.'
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
          'Valor Gasto',
          'Saldo Prev.',
          'Apuração',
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
      'Custos por Natureza / Categoria',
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
          'Valor Gasto',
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
      'Principais fornecedores ordenados por volume de custos realizados.'
    );
    autoTable(doc, {
      startY: y,
      margin: { left: MARGIN_X, right: MARGIN_X, bottom: 18 },
      head: [['Fornecedor / Credor', 'Itens', 'Valor Gasto', 'Pago', 'Pendente', 'Part.']],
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

  applyPageFooters(
    doc,
    `Controladoria Projetele · Relatório Gerencial — ${model.scopeLabel}`
  );

  doc.save(model.filename);
  return model.filename;
}
