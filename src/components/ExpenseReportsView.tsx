import {MeasuredCashPanel} from './MeasuredCashPanel';
import {OperationPanel} from './OperationPanel';
import {useFinancialYear} from './FinancialYear';
import {usePortfolioFinancialData} from './usePortfolioFinancialData';
import {portfolioFinancialView} from '../utils/portfolioFinancialView';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CalendarRange,
  CheckCircle2,
  Download,
  FileText,
  FilterX,
  Loader2,
  Minus,
  Plus,
  Printer,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  COST_CATEGORY_GROUPS,
  collectCustomCostCategories,
  type ExpenseReportFilter,
  type LancamentoPaymentStatus,
  type Obra,
} from '../types/construction';
import {
  computeCategoryBreakdown,
  computeExpenseReport,
  computeMonthlyBillingSeries,
  computeObraSummary,
  computePortfolioCostTimeline,
  exportExpenseReportToCsv,
  formatCompactCurrency,
  formatCurrency,
  formatDateBR,
  formatPercent,
  formatQuantity,
  formatSignedCurrency,
} from '../utils/finance';
import { CostEvolutionChart } from './CostEvolutionChart';
import { CategoryBreakdownChart, MonthlyBillingChart } from './InteractiveCharts';
import { ObraBudgetRechartsCard } from './ObraBudgetRechartsCard';
import { exportConsolidatedReportToPdf } from '../utils/pdfReport';

interface ExpenseReportsViewProps {
  obras: Obra[];
  customCategories?: string[];
  initialObraId?: string;
  onSelectObra: (obraId: string) => void;
  onNewPlannedCost: (obraId?: string) => void;
  onNewRealizedCost: (obraId?: string) => void;
  onNewMeasurement?: (obraId?: string) => void;
  onOpenSettings?: () => void;
}

type ReportTab =
  | 'por_obra'
  | 'por_categoria'
  | 'fornecedores'
  | 'mensal'
  | 'detalhado';

export function ExpenseReportsView({
  obras: baseObras,
  customCategories: savedCustomCategories = [],
  initialObraId,
  onSelectObra,
  onNewPlannedCost,
  onNewRealizedCost,
  onNewMeasurement,
  onOpenSettings,
}: ExpenseReportsViewProps) {
  const year=useFinancialYear();
  const {cashRows,fiscalRows,cashError,financialReady}=usePortfolioFinancialData(baseObras);
  const [cashBasis,setCashBasis]=useState(true);
  const cashMode=cashBasis;
  const obras=useMemo(()=>baseObras.map(o=>portfolioFinancialView(o,cashRows.filter(r=>r.obra_id===o.id),fiscalRows,cashMode,year)),[baseObras,cashRows,fiscalRows,cashMode,year]);
  const [obraId, setObraId] = useState<string>(initialObraId || 'todas');
  const [monthFrom, setMonthFrom] = useState<string>('');
  const [monthTo, setMonthTo] = useState<string>('');
  const [category, setCategory] = useState<string>('todas');
  const [entryType, setEntryType] = useState<
    'todos' | 'custo_realizado' | 'custo_previsto'
  >('todos');
  const [status, setStatus] = useState<'todos' | LancamentoPaymentStatus>('todos');
  const [activeTab, setActiveTab] = useState<ReportTab>('por_obra');
  const [exportingPdf, setExportingPdf] = useState(false);
  const [pdfError, setPdfError] = useState('');

  const costCurveChartRef = useRef<HTMLDivElement>(null);
  const categoryChartRef = useRef<HTMLDivElement>(null);
  const billingChartRef = useRef<HTMLDivElement>(null);
  const rechartsBudgetRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (initialObraId) {
      setObraId(initialObraId);
    }
  }, [initialObraId]);

  const effectiveObraId = useMemo(() => {
    if (obraId === 'todas') return 'todas';
    return obras.some((o) => o.id === obraId) ? obraId : 'todas';
  }, [obraId, obras]);

  const customCategories = useMemo(() => {
    const merged = new Set([
      ...savedCustomCategories,
      ...collectCustomCostCategories(obras),
    ]);
    return Array.from(merged).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [obras, savedCustomCategories]);

  const filter: ExpenseReportFilter = useMemo(
    () => ({
      obraId: effectiveObraId,
      monthFrom,
      monthTo,
      category,
      entryType,
      status,
    }),
    [effectiveObraId, monthFrom, monthTo, category, entryType, status]
  );

  const report = useMemo(() => computeExpenseReport(obras, filter), [obras, filter]);

  const scopedObras = useMemo(
    () =>
      effectiveObraId === 'todas'
        ? obras
        : obras.filter((o) => o.id === effectiveObraId),
    [obras, effectiveObraId]
  );

  const scopedSingleObra = scopedObras.length === 1 ? scopedObras[0] : undefined;

  const budgetedObras=useMemo(()=>scopedObras.filter(obra=>computeObraSummary(obra).totalPrevisto>0),[scopedObras]);
  const hasUnbudgeted=budgetedObras.length<scopedObras.length;
  const hasBudget=report.previstoTotal>0;
  const scopedTimeline=useMemo(()=>computePortfolioCostTimeline(budgetedObras),[budgetedObras]);

  const scopedCategoryBreakdown = useMemo(
    () => computeCategoryBreakdown(scopedObras, customCategories),
    [scopedObras, customCategories]
  );

  const scopedBillingSeries = useMemo(
    () => computeMonthlyBillingSeries(scopedObras),
    [scopedObras]
  );

  const scopedObrasWithSummaries = useMemo(
    () =>
      scopedObras.map((obra) => ({
        obra,
        summary: computeObraSummary(obra),
      })),
    [scopedObras]
  );

  const categoryTotals = useMemo(() => {
    return report.byCategory.reduce(
      (acc, cat) => ({
        itens: acc.itens + cat.itensCount,
        previsto: acc.previsto + cat.previsto,
        realizado: acc.realizado + cat.realizado,
        pago: acc.pago + cat.pago,
        pendente: acc.pendente + cat.pendente,
      }),
      {
        itens: 0,
        previsto: 0,
        realizado: 0,
        pago: 0,
        pendente: 0,
      }
    );
  }, [report.byCategory]);

  const supplierTotals = useMemo(() => {
    return report.bySupplier.reduce(
      (acc, sup) => ({
        itens: acc.itens + sup.itensCount,
        realizado: acc.realizado + sup.realizadoTotal,
        pago: acc.pago + sup.pagoTotal,
        pendente: acc.pendente + sup.pendenteTotal,
        previsto: acc.previsto + sup.previstoTotal,
      }),
      { itens: 0, realizado: 0, pago: 0, pendente: 0, previsto: 0 }
    );
  }, [report.bySupplier]);

  const filteredItemsTotals = useMemo(() => {
    let previsto = 0;
    let realizado = 0;
    for (const item of report.items) {
      if (item.type === 'custo_previsto') {
        previsto += item.amount;
      } else {
        realizado += item.amount;
      }
    }
    return {
      previsto: Math.round(previsto * 100) / 100,
      realizado: Math.round(realizado * 100) / 100,
      totalGeral: Math.round((previsto + realizado) * 100) / 100,
    };
  }, [report.items]);

  const hasActiveFilters =
    effectiveObraId !== 'todas' ||
    monthFrom !== '' ||
    monthTo !== '' ||
    category !== 'todas' ||
    entryType !== 'todos' ||
    status !== 'todos';

  const handleClearFilters = () => {
    setObraId('todas');
    setMonthFrom('');
    setMonthTo('');
    setCategory('todas');
    setEntryType('todos');
    setStatus('todos');
  };

  const handleExportCsv = () => {
    const csv = exportExpenseReportToCsv(report);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const suffix = scopedSingleObra
      ? scopedSingleObra.code.toLowerCase()
      : 'consolidado';
    link.href = url;
    link.download = `relatorio-gerencial-${suffix}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handlePrint = () => {
    window.print();
  };

  const handleExportPdf = async () => {
    if (exportingPdf) return;
    setPdfError('');
    setExportingPdf(true);
    try {
      await exportConsolidatedReportToPdf({
        obras,
        filter,
        customCategories,
        scopeLabel: scopedSingleObra
          ? `${scopedSingleObra.code} - ${scopedSingleObra.name}`
          : `Portfólio Consolidado (${report.totalObras} obras)`,
        chartTargets: [
          {
            element: costCurveChartRef.current,
            title: 'Evolução Mensal: Valor Previsto vs. Desembolso',
            subtitle: 'Evolução mensal e acumulada (Curva S) no escopo filtrado.',
          },
          {
            element: categoryChartRef.current,
            title: 'Desembolsos por natureza',
            subtitle: 'Distribuição dos desembolsos por natureza.',
          },
          {
            element: billingChartRef.current,
            title: 'Recebimentos e desembolsos mensais',
            subtitle: cashMode?'Fluxo financeiro mensal.':'Medições e custos por competência.',
          },
          {
            element: rechartsBudgetRef.current,
            title: 'Comparativo por Obra (Recharts)',
            subtitle: 'Contrato, Valor Previsto, Desembolso e consumo percentual.',
          },
        ],
      });
    } catch (err) {
      setPdfError(
        err instanceof Error
          ? err.message
          : 'Não foi possível gerar o arquivo PDF do relatório.'
      );
    } finally {
      setExportingPdf(false);
    }
  };

  const isOverrun = report.desvioTotal < -0.005;
  const isResultProfit = report.statusResultadoTotal === 'lucro';
  const isResultLoss = report.statusResultadoTotal === 'prejuizo';
  const targetObraIdForAction =
    effectiveObraId !== 'todas' ? effectiveObraId : obras[0]?.id;

  if (!financialReady && baseObras.length) return <div className="surface-card p-8 text-center" role={cashError?'alert':'status'}>{cashError ? 'Não foi possível consultar as movimentações e medições: '+cashError : 'Carregando movimentações financeiras e medições…'}</div>;
  if (obras.length === 0) {
    return (
      <section className="rounded-2xl surface-card p-8 sm:p-12 text-center">
        <h1 className="text-xl font-bold text-slate-950">
          Relatórios Gerenciais de Controladoria
        </h1>
        <p className="mt-2 text-sm text-slate-600 max-w-lg mx-auto">
          Cadastre uma obra e seu centro de custo único para gerar relatórios gerenciais
          de custos, orçamento previsto versus realizado, receitas, Curva ABC de fornecedores,
          gastos discriminados e exportação em CSV/PDF.
        </p>
      </section>
    );
  }

  return (
    <div className="space-y-9">
      {/* Print-only Header */}
      <div className="print-only border-b border-slate-300 pb-4 mb-4">
        <div className="flex items-baseline justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-slate-950">
              Relatório de Controladoria — Custos, Previsto vs. Realizado e Recebimentos
            </h1>
            <p className="text-xs text-slate-600 mt-1">
              {scopedSingleObra
                ? `Obra: ${scopedSingleObra.code} · ${scopedSingleObra.name} · CC Único: ${
                    scopedSingleObra.costCenters[0]?.code ?? 'CC-01'
                  } — ${scopedSingleObra.costCenters[0]?.name ?? 'Centro de Custo da Obra'}`
                : `Portfólio Consolidado (${report.totalObras} obras · 1 centro de custo único por obra)`}
            </p>
          </div>
          <span className="font-mono text-xs text-slate-500">
            Emitido em {formatDateBR(new Date().toISOString().slice(0, 10))}
          </span>
        </div>
      </div>

      {cashMode && !monthFrom && !monthTo && category==='todas' && entryType==='todos' && status==='todos' && <OperationPanel views={scopedObras}/>}
      {/* Screen Header */}
      <section className="no-print flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
        <div>
          <h1 className="text-2xl sm:text-[26px] font-bold tracking-tight text-slate-950">
            Relatórios Gerenciais: Custos, Orçamento e Recebimentos
          </h1>
          <p className="mt-1 text-sm text-slate-600 tabular-nums">
            {scopedSingleObra
              ? `${scopedSingleObra.code} · ${scopedSingleObra.name} · CC Único: ${
                  scopedSingleObra.costCenters[0]?.code ?? 'CC-01'
                } — ${scopedSingleObra.costCenters[0]?.name ?? 'Centro de Custo'}`
              : `${report.totalObras} ${
                  report.totalObras === 1 ? 'obra monitorada' : 'obras monitoradas'
                } · 1 centro de custo único por obra · Orçamento Previsto × Realizado, Recebimentos e Gastos Discriminados`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onNewMeasurement && (
            <button
              type="button"
              onClick={() => onNewMeasurement(targetObraIdForAction)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3.5 text-xs font-medium text-emerald-700 hover:bg-emerald-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              Lançar Medição
            </button>
          )}

          <button
            type="button"
            onClick={() => onNewPlannedCost(targetObraIdForAction)}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-blue-200 bg-white px-3.5 text-xs font-medium text-blue-700 hover:bg-blue-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            Valor Previsto
          </button>

          <button
            type="button"
            onClick={() => onNewRealizedCost(targetObraIdForAction)}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50/90 px-3.5 text-xs font-semibold text-blue-800 hover:bg-blue-100 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            Desembolso
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            Exportar CSV
          </button>

          <button
            type="button"
            data-testid="reports-export-pdf-btn"
            onClick={handleExportPdf}
            disabled={exportingPdf}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-slate-900 px-4 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60 disabled:cursor-wait transition-colors whitespace-nowrap shrink-0"
          >
            {exportingPdf ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <FileText className="h-3.5 w-3.5" />
            )}
            {exportingPdf ? 'Gerando PDF...' : 'Exportar PDF'}
          </button>

          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Printer className="h-3.5 w-3.5" />
            Imprimir
          </button>
        </div>
      </section>

      {pdfError && (
        <div
          role="alert"
          className="no-print rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs text-rose-700 flex items-center justify-between gap-2"
        >
          <span>{pdfError}</span>
          <button
            type="button"
            onClick={() => setPdfError('')}
            className="font-medium underline shrink-0"
          >
            Fechar
          </button>
        </div>
      )}

      {/* Filters Card */}
      <section
        aria-label="Filtros dos relatórios gerenciais"
        className="no-print rounded-xl surface-card p-5 sm:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <h2 className="text-sm font-semibold text-slate-900">
            Filtros Analíticos do Relatório
          </h2>{cashError&&<p role="alert">Caixa importado indisponível: {cashError}</p>}{obras.length>0&&<label className="block my-2 text-sm font-semibold">Base do relatório <select className="ml-2 rounded border p-1" value={cashBasis?'cash':'competencia'} onChange={ev=>setCashBasis(ev.target.value==='cash')}><option value="cash">Caixa realizado</option><option value="competencia">Competência / medições</option></select></label>}
          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleClearFilters}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 hover:underline whitespace-nowrap"
            >
              <FilterX className="h-3.5 w-3.5" />
              Limpar filtros
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3.5">
          <div className="lg:col-span-3">
            <label
              htmlFor="report-obra"
              className="block text-xs font-medium text-slate-600 mb-1.5"
            >
              Obra / Centro de Custo Único
            </label>
            <select
              id="report-obra"
              value={effectiveObraId}
              onChange={(e) => setObraId(e.target.value)}
              className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-blue-700 focus:outline-none"
            >
              <option value="todas">Todas as Obras ({obras.length})</option>
              {obras.map((o) => {
                const cc = o.costCenters[0];
                return (
                  <option key={o.id} value={o.id}>
                    {o.code} — {o.name} {cc ? `(${cc.code})` : ''}
                  </option>
                );
              })}
            </select>
          </div>

          <div className="lg:col-span-2">
            <label
              htmlFor="report-month-from"
              className="block text-xs font-medium text-slate-600 mb-1.5"
            >
              Mês Inicial
            </label>
            <input
              id="report-month-from"
              type="month"
              value={monthFrom}
              onChange={(e) => setMonthFrom(e.target.value)}
              className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs font-mono text-slate-900 focus:border-blue-700 focus:outline-none"
            />
          </div>

          <div className="lg:col-span-2">
            <label
              htmlFor="report-month-to"
              className="block text-xs font-medium text-slate-600 mb-1.5"
            >
              Mês Final
            </label>
            <input
              id="report-month-to"
              type="month"
              value={monthTo}
              onChange={(e) => setMonthTo(e.target.value)}
              className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs font-mono text-slate-900 focus:border-blue-700 focus:outline-none"
            />
          </div>

          <div className="lg:col-span-2">
            <label
              htmlFor="report-category"
              className="block text-xs font-medium text-slate-600 mb-1.5"
            >
              Natureza de Custo
            </label>
            <select
              id="report-category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-blue-700 focus:outline-none"
            >
              <option value="todas">Todas as Naturezas</option>
              {COST_CATEGORY_GROUPS.map((group) => (
                <optgroup key={group.label} label={group.label}>
                  {group.items.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </optgroup>
              ))}
              {customCategories.length > 0 && (
                <optgroup label="Naturezas Personalizadas">
                  {customCategories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>

          <div className="sm:col-span-2 lg:col-span-3 grid grid-cols-2 gap-2.5">
            <div>
              <label
                htmlFor="report-type"
                className="block text-xs font-medium text-slate-600 mb-1.5"
              >
                Tipo
              </label>
              <select
                id="report-type"
                value={entryType}
                onChange={(e) =>
                  setEntryType(
                    e.target.value as 'todos' | 'custo_realizado' | 'custo_previsto'
                  )
                }
                className="h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900 focus:border-blue-700 focus:outline-none"
              >
                <option value="todos">Todos</option>
                <option value="custo_realizado">Desembolso</option>
                <option value="custo_previsto">Valor Previsto</option>
              </select>
            </div>
            <div>
              <label
                htmlFor="report-status"
                className="block text-xs font-medium text-slate-600 mb-1.5"
              >
                Situação
              </label>
              <select
                id="report-status"
                value={status}
                onChange={(e) =>
                  setStatus(e.target.value as 'todos' | LancamentoPaymentStatus)
                }
                className="h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900 focus:border-blue-700 focus:outline-none"
              >
                <option value="todos">Todas</option>
                <option value="Pago">Pago</option>
                <option value="Pendente">Pendente</option>
                <option value="Previsto">Previsto</option>
              </select>
            </div>
          </div>
        </div>
      </section>

      {/* Executive KPI Cards: 3 Pilares Financeiros + Apuração */}
      <section aria-label="Indicadores do relatório gerencial">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
          <div className="rounded-xl surface-card p-5 sm:p-6">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-slate-500">
                {report.hasVariableContracts && report.receitaContratadaTotal === 0 ? 'Faturamento medido' : report.hasVariableContracts ? 'Contratos fixos (valor global)' : 'Valor Global do Contrato'}
              </p>
              <span className="text-xs font-medium text-emerald-700 whitespace-nowrap shrink-0">
                {report.hasVariableContracts ? 'Por medição' : 'Teto fixo'}
              </span>
            </div>
            <p className="mt-2.5 text-[20px] sm:text-xl 2xl:text-[23px] font-bold font-mono tabular-nums tracking-tight text-slate-950 whitespace-nowrap">
              {formatCurrency(report.hasVariableContracts && report.receitaContratadaTotal === 0 ? report.receitaMedidaTotal : report.receitaContratadaTotal)}
            </p>
            <div className="mt-4 space-y-1 text-xs text-slate-600 tabular-nums">
              <p>
                Medido: <strong className="font-mono text-emerald-700 whitespace-nowrap">{formatCompactCurrency(report.receitaMedidaTotal)}</strong>
              </p>
              <p className="text-slate-500">
                Rec.: {formatCompactCurrency(report.receitaRecebidaTotal)} · A rec.: {formatCompactCurrency(report.receitaAReceberTotal)}
              </p>
            </div>
          </div>

          <div className="rounded-xl surface-card p-5 sm:p-6">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-slate-500">
                Valor Previsto
              </p>
              <span className="text-xs font-medium text-blue-700 whitespace-nowrap shrink-0">
                Planejado
              </span>
            </div>
            <p className="mt-2.5 text-[20px] sm:text-xl 2xl:text-[23px] font-bold font-mono tabular-nums tracking-tight text-blue-700 whitespace-nowrap">
              {hasBudget?formatCurrency(report.previstoTotal):'Não aplicável'}
            </p>
            <p className="mt-4 text-xs text-slate-500 tabular-nums">
              Margem prev. (Contrato − Prev.):{' '}
              <strong
                className={`font-mono font-semibold ${
                  report.resultadoPrevistoTotal >= 0 ? 'text-blue-700' : 'text-rose-700'
                }`}
              >
                {report.hasVariableContracts||!hasBudget ? '—' : formatSignedCurrency(report.resultadoPrevistoTotal)}
              </strong>
            </p>
          </div>

          <div className="rounded-xl surface-card p-5 sm:p-6">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-slate-500">
                Desembolso
              </p>
              <span
                className={`text-xs font-semibold shrink-0 ${
                  isOverrun ? 'text-rose-700' : 'text-emerald-700'
                }`}
              >
                {hasBudget?(isOverrun ? 'Estouro nas obras orçadas' : 'Sem estouro nas obras orçadas'):'Sem orçamento'}
              </span>
            </div>
            <p className="mt-2.5 text-[20px] sm:text-xl 2xl:text-[23px] font-bold font-mono tabular-nums tracking-tight text-slate-950 whitespace-nowrap">
              {formatCurrency(report.realizadoTotal)}
            </p>
            <div className="mt-4 space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-xs text-slate-600 tabular-nums">
                <span className="truncate">
                  Saldo das obras orçadas:{' '}
                  <strong className={`whitespace-nowrap ${isOverrun ? 'text-rose-700' : 'text-emerald-700'}`}>
                    {hasBudget?formatSignedCurrency(report.desvioTotal):'—'}
                  </strong>
                </span>
                <span className="font-mono font-semibold text-slate-800 shrink-0">
                  {hasBudget?formatPercent(report.percentualExecutado):'—'}
                </span>
              </div>
              {hasBudget&&<div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    report.percentualExecutado > 100
                      ? 'bg-rose-600'
                      : report.percentualExecutado >= 90
                      ? 'bg-amber-600'
                      : 'bg-emerald-600'
                  }`}
                  style={{ width: `${Math.min(100, report.percentualExecutado)}%` }}
                />
              </div>}
            </div>
          </div>

          <div
            className={`rounded-xl border p-5 sm:p-6 surface-card-soft-shadow ${
              isResultProfit
                ? 'border-emerald-200/90 bg-gradient-to-br from-emerald-50/75 to-white'
                : isResultLoss
                ? 'border-rose-200/90 bg-gradient-to-br from-rose-50/75 to-white'
                : 'border-slate-200/90 bg-white'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-slate-600">
                {cashMode?'Valor recebido − gasto líquido':report.hasVariableContracts ? 'Apuração (Receita-base − Gasto)' : 'Apuração (Contrato − Gasto)'}
              </p>
              <span
                className={`inline-flex items-center gap-1 text-xs font-semibold shrink-0 ${
                  isResultProfit
                    ? 'text-emerald-700'
                    : isResultLoss
                    ? 'text-rose-700'
                    : 'text-slate-700'
                }`}
              >
                {isResultProfit ? (
                  <>
                    <TrendingUp className="h-3.5 w-3.5" />
                    Saldo positivo
                  </>
                ) : isResultLoss ? (
                  <>
                    <TrendingDown className="h-3.5 w-3.5" />
                    Saldo negativo
                  </>
                ) : (
                  <>
                    <Minus className="h-3.5 w-3.5" />
                    Equilíbrio
                  </>
                )}
              </span>
            </div>
            <p
              className={`mt-2.5 text-[20px] sm:text-xl 2xl:text-[23px] font-bold font-mono tabular-nums tracking-tight whitespace-nowrap ${
                isResultProfit
                  ? 'text-emerald-700'
                  : isResultLoss
                  ? 'text-rose-700'
                  : 'text-slate-950'
              }`}
            >
              {formatSignedCurrency(report.resultadoRealizadoTotal)}
            </p>
            <p className="mt-4 text-xs text-slate-600 tabular-nums">
              {cashMode?'Margem sobre recebimentos':'Margem real'} {formatPercent(report.margemRealizadaPercent)} · Previsto:{' '}
              {report.hasVariableContracts ? '—' : formatPercent(report.margemPrevistaPercent)}
            </p>
          </div>
        </div>
      </section>

      {/* Executive Consolidated Cashflow & Budget Strip */}
      <section
        aria-label="Resumo consolidado de orçamento, custos e receitas"
        className="rounded-xl surface-card overflow-hidden"
      >
        <div className="border-b border-slate-200 px-6 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Resumo de Caixa e Execução do Período
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Pagamentos efetuados, medições faturadas, saldo do previsto e caixa efetivo.
            </p>
          </div>
          <span className="font-mono text-xs text-slate-500 tabular-nums shrink-0">
            {report.items.length}{' '}
            {report.items.length === 1 ? 'despesa discriminada' : 'despesas discriminadas'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-100">
          <div className="px-6 py-4">
            <p className="text-xs text-slate-500">Saldo (Previsto − Gasto)</p>
            <p
              className={`mt-1 font-mono text-sm font-bold tabular-nums ${
                isOverrun ? 'text-rose-700' : 'text-emerald-700'
              }`}
            >
              {hasBudget?formatSignedCurrency(report.desvioTotal):'—'}
            </p>
            <p className="mt-0.5 font-mono text-xs tabular-nums text-slate-500">
              {report.realizadosCount} gastos · {report.previstosCount} previstos
            </p>
          </div>

          <div className="px-6 py-4">
            <p className="text-xs text-slate-500">Gasto Quitado vs. A Pagar</p>
            <p className="mt-1 font-mono text-sm font-bold tabular-nums text-slate-950">
              {formatCurrency(report.pagoTotal)}
            </p>
            <p className="mt-0.5 font-mono text-xs tabular-nums text-amber-700">
              Pendente: {formatCompactCurrency(report.pendenteTotal)}
            </p>
          </div>

          <div className="px-6 py-4">
            <p className="text-xs text-slate-500">{cashMode?'Recebimentos':'Receita Medida (Faturamento)'}</p>
            <p className="mt-1 font-mono text-sm font-bold tabular-nums text-emerald-700">
              {formatCurrency(cashMode?report.receitaRecebidaTotal:report.receitaMedidaTotal)}
            </p>
            <p className="mt-0.5 font-mono text-xs tabular-nums text-slate-500">
              Rec.: {formatCompactCurrency(report.receitaRecebidaTotal)} · A rec.:{' '}
              {formatCompactCurrency(report.receitaAReceberTotal)}
            </p>
          </div>

          <div className="px-6 py-4">
            <p className="text-xs text-slate-500">Saldo positivo</p>
            <p
              className={`mt-1 font-mono text-sm font-bold tabular-nums ${
                report.saldoCaixaReal >= 0 ? 'text-emerald-700' : 'text-rose-700'
              }`}
            >
              {formatSignedCurrency(report.saldoCaixaReal)}
            </p>
            <p className="mt-0.5 font-mono text-xs tabular-nums text-slate-500">
              Recebido − pago: {formatSignedCurrency(report.saldoCaixaReal)}
            </p>
          </div>
        </div>
      </section>

      {cashMode && !cashError && scopedObras.map(o=><MeasuredCashPanel key={o.id} obra={o} filter={filter}/>)}
      {/* 1. Evolução Mensal: Valor Previsto vs. Desembolso */}
      <div ref={costCurveChartRef} data-pdf-chart="reports-cost-curve">
        {budgetedObras.length ? <CostEvolutionChart
          timelineOverride={scopedTimeline}
          title="Evolução Mensal: Valor Previsto vs. Desembolso"
          subtitle={hasUnbudgeted?'Somente obras com orçamento cadastrado.':'Evolução mensal e acumulada das obras filtradas.'}
        />:<section className="surface-card p-6"><h2 className="font-semibold">Controle orçamentário</h2><p className="mt-2 text-sm text-slate-600">Não aplicável: sem orçamento cadastrado. Consulte os recebimentos e custos no gráfico mensal.</p></section>}
      </div>

      {/* 2. Custos por Natureza: Valor Previsto vs. Desembolso */}
      <div ref={categoryChartRef} data-pdf-chart="reports-category-breakdown">
        <CategoryBreakdownChart
          items={scopedCategoryBreakdown}
          totalGlobalBudget={hasUnbudgeted?undefined:report.previstoTotal}
          actualOnly={hasUnbudgeted}
          customCategories={customCategories}
          onOpenSettings={onOpenSettings}
          onQuickAction={() => onNewRealizedCost(targetObraIdForAction)}
          actionLabel="+ Desembolso"
        />
      </div>

      {/* 3. Gráfico de Receita vs. Custo Mensal */}
      <div ref={billingChartRef} data-pdf-chart="reports-monthly-billing">
        <MonthlyBillingChart
          series={scopedBillingSeries} cashMode={cashMode}
          onAddMeasurement={
            onNewMeasurement
              ? () => onNewMeasurement(targetObraIdForAction)
              : undefined
          }
        />
      </div>

      {/* Comparativo por Obra */}
      {scopedObrasWithSummaries.length > 0 && (
        <div ref={rechartsBudgetRef} data-pdf-chart="reports-recharts-budget">
          <ObraBudgetRechartsCard
            obrasWithSummaries={scopedObrasWithSummaries}
            cashMode={cashMode}
            onSelectObra={onSelectObra}
          />
        </div>
      )}

      {/* Structured Report Tables (5 Analytical Tabs) */}
      <section className="rounded-xl surface-card overflow-hidden">
        <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4 border-b border-slate-200 px-6 py-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900 inline-flex items-center gap-2">
              <CalendarRange className="h-4 w-4 text-blue-700" />
              Visões Gerenciais e Extratos Analíticos
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Alterne entre visões por Obra & CC Único, Natureza de Gastos, Curva ABC de Fornecedores, Série Mensal e Gastos Discriminados.
            </p>
          </div>

          <div className="no-print flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 self-start xl:self-auto">
            {(
              [
                { id: 'por_obra', label: 'Por Obra & CC Único' },
                { id: 'por_categoria', label: 'Por Natureza' },
                { id: 'fornecedores', label: `Fornecedores ABC (${report.bySupplier.length})` },
                { id: 'mensal', label: 'Mensal (Prev. × Real. × Receita)' },
                { id: 'detalhado', label: `Extrato Separado (${report.items.length})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-all duration-200 ease-out whitespace-nowrap shrink-0 ${
                  activeTab === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div key={activeTab} className="tab-panel-enter">
          {activeTab === 'por_obra' && (
            <div className="overflow-x-auto overscroll-x-contain" role="region" aria-label="Tabela por obra e centro de custo" tabIndex={0}>
              <table className="w-full min-w-[1530px] table-fixed text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                    <th className="w-[340px] py-4 pl-5 pr-3">Obra & CC Único</th>
                    <th className="w-[150px] py-4 px-3 text-right">Contrato</th>
                    <th className="w-[150px] py-4 px-3 text-right">Medido</th>
                    <th className="w-[150px] py-4 px-3 text-right">Previsto</th>
                    <th className="w-[160px] py-4 px-3 text-right">Desembolso</th>
                    <th className="w-[160px] py-4 px-3 text-right">Saldo</th>
                    <th className="w-[180px] py-4 px-3 text-right">Apuração</th>
                    <th className="w-[140px] py-4 px-3 text-center">Situação</th>
                    <th className="no-print w-[100px] py-4 pl-3 pr-5 text-right">Ação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {report.byObra.map((row) => {
                    const isProfit = row.statusResultado === 'lucro';
                    const isLoss = row.statusResultado === 'prejuizo';
                    return (
                      <tr key={row.obraId} className="hover:bg-blue-50/35 transition-colors align-middle">
                        <td className="py-4 pl-5 pr-3 min-w-0">
                          <button
                            type="button"
                            onClick={() => onSelectObra(row.obraId)}
                            className="text-left group block w-full min-w-0"
                          >
                            <div className="text-sm font-semibold text-slate-900 group-hover:text-blue-700 transition-colors break-words" title={row.obraName}>
                              {row.obraName}
                            </div>
                            <div className="text-[11px] text-slate-500 mt-1 leading-relaxed break-words" title={`${row.obraCode} · ${row.client} · ${row.ccCode} — ${row.ccName}`}>
                              <span className="font-mono">{row.obraCode}</span>
                              <span aria-hidden="true"> · </span>
                              <span>{row.client}</span>
                              <span aria-hidden="true"> · </span>
                              <span className="font-mono font-medium text-blue-700">
                                {row.ccCode} — {row.ccName}
                              </span>
                            </div>
                          </button>
                        </td>
                        <td className="py-4 px-3 text-right font-mono text-xs tabular-nums text-slate-700 whitespace-nowrap">
                          <div>{row.variableContract ? 'Por medição' : formatCurrency(row.receitaContratada)}</div>
                        </td>
                        <td className="py-4 px-3 text-right font-mono text-xs tabular-nums text-emerald-700 whitespace-nowrap">
                          {formatCurrency(row.receitaMedida)}
                        </td>
                        <td className="py-4 px-3 text-right font-mono text-xs tabular-nums font-semibold text-blue-700 whitespace-nowrap">
                          {row.previstoTotal>0?formatCurrency(row.previstoTotal):'—'}
                        </td>
                        <td className="py-4 px-3 text-right font-mono text-xs tabular-nums font-semibold text-slate-950 whitespace-nowrap">
                          {formatCurrency(row.realizadoTotal)}
                          <span className="block font-normal text-[10px] text-slate-500">
                            {row.previstoTotal>0?formatPercent(row.percentualExecutado)+' exec.':'Sem orçamento'}
                          </span>
                        </td>
                        <td
                          className={`py-4 px-3 text-right font-mono text-xs tabular-nums font-semibold whitespace-nowrap ${
                            row.desvio >= 0 ? 'text-emerald-700' : 'text-rose-700'
                          }`}
                        >
                          {row.previstoTotal>0?formatSignedCurrency(row.desvio):'—'}
                        </td>
                        <td className="py-4 px-3 text-right whitespace-nowrap">
                          <span
                            className={`flex flex-col items-end gap-0.5 font-mono text-xs tabular-nums font-semibold ${
                              isProfit
                                ? 'text-emerald-700'
                                : isLoss
                                ? 'text-rose-700'
                                : 'text-slate-700'
                            }`}
                          >
                            <span>{isProfit ? 'Saldo positivo' : isLoss ? 'Saldo negativo' : 'Equil.'}</span>
                            <span>{formatSignedCurrency(row.resultadoRealizado)}</span>
                          </span>
                          <span className="block font-mono text-[10px] tabular-nums text-slate-500">
                            Margem {formatPercent(row.margemRealizadaPercent)}
                          </span>
                        </td>
                        <td className="py-4 px-3 text-center whitespace-nowrap">
                          {row.previstoTotal<=0 ? <span className="text-slate-500">Sem orçamento</span> : row.situacao === 'estourado' ? (
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-rose-700">
                              <AlertTriangle className="h-3.5 w-3.5" />
                              Estourado
                            </span>
                          ) : row.situacao === 'atencao' ? (
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700">
                              <AlertTriangle className="h-3.5 w-3.5" />
                              Atenção
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              No Orç.
                            </span>
                          )}
                        </td>
                        <td className="no-print py-4 pl-3 pr-5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => onSelectObra(row.obraId)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:border-blue-700 hover:text-blue-700 transition-colors whitespace-nowrap"
                          >
                            Abrir
                            <ArrowRight className="h-3 w-3" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="border-t border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-900">
                    <td className="py-4 pl-5 pr-3 truncate">
                      Total ({report.totalObras}{' '}
                      {report.totalObras === 1 ? 'obra' : 'obras'})
                    </td>
                    <td className="py-4 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                      {report.hasVariableContracts&&report.receitaContratadaTotal===0?'Por medição':formatCurrency(report.receitaContratadaTotal)}
                    </td>
                    <td className="py-4 px-3 text-right font-mono tabular-nums text-emerald-700 whitespace-nowrap">
                      {formatCurrency(report.receitaMedidaTotal)}
                    </td>
                    <td className="py-4 px-3 text-right font-mono tabular-nums text-blue-700 whitespace-nowrap">
                      {hasBudget?formatCurrency(report.previstoTotal):'—'}
                    </td>
                    <td className="py-4 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                      {formatCurrency(report.realizadoTotal)}
                    </td>
                    <td
                      className={`py-4 px-3 text-right font-mono tabular-nums whitespace-nowrap ${
                        report.desvioTotal >= 0 ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {hasBudget?formatSignedCurrency(report.desvioTotal):'—'}
                    </td>
                    <td
                      className={`py-4 px-3 text-right font-mono tabular-nums whitespace-nowrap ${
                        isResultProfit
                          ? 'text-emerald-700'
                          : isResultLoss
                          ? 'text-rose-700'
                          : 'text-slate-800'
                      }`}
                    >
                      {formatSignedCurrency(report.resultadoRealizadoTotal)}
                    </td>
                    <td className="py-4 px-3" />
                    <td className="py-4 pl-3 pr-5" />
                  </tr>
                </tfoot>
              </table>
            </div>
          )}

          {activeTab === 'por_categoria' && (
            <div className="overflow-x-auto">
              <table className="w-full table-fixed text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                    <th className="py-3 pl-4 pr-2">Natureza / Categoria de Custo</th>
                    <th className="w-[48px] py-3 px-2 text-right">Itens</th>
                    <th className="w-[98px] py-3 px-2 text-right">Previsto</th>
                    <th className="w-[100px] py-3 px-2 text-right">Desembolso</th>
                    <th className="w-[96px] py-3 px-2 text-right">Pago</th>
                    <th className="w-[96px] py-3 px-2 text-right">Pendente</th>
                    <th className="w-[98px] py-3 px-2 text-right">Saldo</th>
                    <th className="w-[64px] py-3 pl-2 pr-4 text-right">% Part.</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {report.byCategory.map((cat) => (
                    <tr key={cat.category} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3.5 pl-6 pr-3 font-medium text-slate-900">
                        {cat.category}
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono text-xs tabular-nums text-slate-600">
                        {cat.itensCount}
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono text-xs tabular-nums font-semibold text-blue-700 whitespace-nowrap">
                        {formatCurrency(cat.previsto)}
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono text-xs tabular-nums font-semibold text-slate-950 whitespace-nowrap">
                        {formatCurrency(cat.realizado)}
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono text-xs tabular-nums text-slate-700 whitespace-nowrap">
                        {formatCurrency(cat.pago)}
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono text-xs tabular-nums text-amber-700 whitespace-nowrap">
                        {formatCurrency(cat.pendente)}
                      </td>
                      <td
                        className={`py-3.5 px-3 text-right font-mono text-xs tabular-nums font-medium whitespace-nowrap ${
                          cat.previsto > 0
                            ? cat.desvio >= 0
                              ? 'text-emerald-700'
                              : 'text-rose-700'
                            : 'text-slate-500'
                        }`}
                      >
                        {!hasUnbudgeted&&cat.previsto > 0 ? formatSignedCurrency(cat.desvio) : '—'}
                      </td>
                      <td className="py-3.5 pl-3 pr-6 text-right font-mono text-xs tabular-nums text-slate-700 whitespace-nowrap">
                        {formatPercent(cat.participacaoRealizadoPercent)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-900">
                    <td className="py-3 pl-6 pr-3">Total por natureza</td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums">
                      {categoryTotals.itens}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-blue-700 whitespace-nowrap">
                      {formatCurrency(categoryTotals.previsto)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                      {formatCurrency(categoryTotals.realizado)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                      {formatCurrency(categoryTotals.pago)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-amber-700 whitespace-nowrap">
                      {formatCurrency(categoryTotals.pendente)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                      {!hasUnbudgeted?formatSignedCurrency(categoryTotals.previsto - categoryTotals.realizado):'—'}
                    </td>
                    <td className="py-3 pl-3 pr-6 text-right font-mono tabular-nums">
                      {categoryTotals.realizado > 0 ? '100,0%' : '0,0%'}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}

          {activeTab === 'fornecedores' && (
            report.bySupplier.length === 0 ? (
              <div className="px-6 py-12 text-center text-sm text-slate-500">
                Nenhum fornecedor encontrado para os filtros aplicados.
              </div>
            ) : (
              <>
                <div className="hidden md:block">
                  <table className="w-full table-fixed text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                        <th className="py-3 pl-4 pr-2">Curva ABC / Fornecedor ou Credor</th>
                        <th className="w-[52px] py-3 px-2 text-right">Itens</th>
                        <th className="w-[108px] py-3 px-2 text-right">Desembolso</th>
                        <th className="w-[104px] py-3 px-2 text-right">Pago</th>
                        <th className="w-[104px] py-3 px-2 text-right">Pendente</th>
                        <th className="w-[104px] py-3 px-2 text-right">Previsto</th>
                        <th className="w-[68px] py-3 pl-2 pr-4 text-right">% Part.</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {report.bySupplier.map((sup, idx) => (
                        <tr key={sup.supplier} className="hover:bg-slate-50/80 transition-colors">
                          <td className="py-3 pl-4 pr-2">
                            <div className="flex items-baseline gap-1.5 min-w-0">
                              <span className="font-mono text-[11px] text-slate-400 shrink-0">
                                #{String(idx + 1).padStart(2, '0')}
                              </span>
                              <span
                                className="font-medium text-slate-900 truncate"
                                title={sup.supplier}
                              >
                                {sup.supplier}
                              </span>
                            </div>
                          </td>
                          <td className="py-3 px-2 text-right font-mono tabular-nums text-slate-600">
                            {sup.itensCount}
                          </td>
                          <td className="py-3 px-2 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                            {formatCurrency(sup.realizadoTotal)}
                          </td>
                          <td className="py-3 px-2 text-right font-mono tabular-nums text-emerald-700 whitespace-nowrap">
                            {formatCurrency(sup.pagoTotal)}
                          </td>
                          <td className="py-3 px-2 text-right font-mono tabular-nums text-amber-700 whitespace-nowrap">
                            {formatCurrency(sup.pendenteTotal)}
                          </td>
                          <td className="py-3 px-2 text-right font-mono tabular-nums text-blue-700 whitespace-nowrap">
                            {formatCurrency(sup.previstoTotal)}
                          </td>
                          <td className="py-3 pl-2 pr-4 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                            {formatPercent(sup.participacaoRealizadoPercent)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="border-t border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-900">
                        <td className="py-3 pl-4 pr-2 truncate">
                          Total ({report.bySupplier.length}{' '}
                          {report.bySupplier.length === 1 ? 'fornecedor' : 'fornecedores'})
                        </td>
                        <td className="py-3 px-2 text-right font-mono tabular-nums">
                          {supplierTotals.itens}
                        </td>
                        <td className="py-3 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                          {formatCurrency(supplierTotals.realizado)}
                        </td>
                        <td className="py-3 px-2 text-right font-mono tabular-nums text-emerald-700 whitespace-nowrap">
                          {formatCurrency(supplierTotals.pago)}
                        </td>
                        <td className="py-3 px-2 text-right font-mono tabular-nums text-amber-700 whitespace-nowrap">
                          {formatCurrency(supplierTotals.pendente)}
                        </td>
                        <td className="py-3 px-2 text-right font-mono tabular-nums text-blue-700 whitespace-nowrap">
                          {formatCurrency(supplierTotals.previsto)}
                        </td>
                        <td className="py-3 pl-2 pr-4 text-right font-mono tabular-nums">
                          {supplierTotals.realizado > 0 ? '100,0%' : '0,0%'}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>

                <div className="md:hidden divide-y divide-slate-100">
                  {report.bySupplier.map((sup, idx) => (
                    <div key={sup.supplier} className="px-4 py-3.5 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <span className="font-mono text-[11px] text-slate-400 mr-1.5">
                            #{String(idx + 1).padStart(2, '0')}
                          </span>
                          <span className="text-sm font-medium text-slate-900 break-words">
                            {sup.supplier}
                          </span>
                        </div>
                        <span className="font-mono text-xs tabular-nums text-slate-600 shrink-0">
                          {sup.itensCount} {sup.itensCount === 1 ? 'item' : 'itens'} ·{' '}
                          {formatPercent(sup.participacaoRealizadoPercent)}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="text-slate-500">Gasto</span>
                          <span className="font-mono tabular-nums font-semibold text-slate-900">
                            {formatCurrency(sup.realizadoTotal)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-slate-500">Pago</span>
                          <span className="font-mono tabular-nums text-emerald-700">
                            {formatCurrency(sup.pagoTotal)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-slate-500">Pendente</span>
                          <span className="font-mono tabular-nums text-amber-700">
                            {formatCurrency(sup.pendenteTotal)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-slate-500">Previsto</span>
                          <span className="font-mono tabular-nums text-blue-700">
                            {formatCurrency(sup.previstoTotal)}
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}
                  <div className="bg-slate-50/80 px-4 py-3 text-xs font-semibold text-slate-900 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200">
                    <span>
                      Total ({report.bySupplier.length}{' '}
                      {report.bySupplier.length === 1 ? 'fornecedor' : 'fornecedores'})
                    </span>
                    <span className="font-mono tabular-nums">
                      Gasto: {formatCurrency(supplierTotals.realizado)}
                    </span>
                  </div>
                </div>
              </>
            )
          )}

          {activeTab === 'mensal' && (
            report.byMonth.length === 0 ? (
              <div className="px-6 py-12 text-center text-sm text-slate-500">
                Nenhuma movimentação mensal encontrada para os filtros selecionados.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                      <th className="py-3 pl-6 pr-3">Mês</th>
                      <th className="py-3 px-3 text-right">Valor Previsto Mês</th>
                      <th className="py-3 px-3 text-right">Desembolso Mês</th>
                      <th className="py-3 px-3 text-right">Saldo Mês</th>
                      <th className="py-3 px-3 text-right">{cashMode?'Recebido mês':'Medido mês'}</th>
                      <th className="py-3 px-3 text-right">Caixa Mês</th>
                      <th className="py-3 px-3 text-right">Previsto Acum.</th>
                      <th className="py-3 px-3 text-right">Gasto Acum.</th>
                      <th className="py-3 pl-3 pr-6 text-right">Saldo Acum.</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {report.byMonth.map((row) => (
                      <tr key={row.monthKey} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3 pl-6 pr-3 font-mono text-xs font-semibold text-slate-800 whitespace-nowrap">
                          {row.label}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-xs tabular-nums font-semibold text-blue-700 whitespace-nowrap">
                          {formatCurrency(row.previstoPeriodo)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-xs tabular-nums font-semibold text-slate-950 whitespace-nowrap">
                          {formatCurrency(row.realizadoPeriodo)}
                        </td>
                        <td
                          className={`py-3 px-3 text-right font-mono text-xs tabular-nums whitespace-nowrap ${
                            row.desvioPeriodo >= 0 ? 'text-emerald-700' : 'text-rose-700'
                          }`}
                        >
                          {!hasUnbudgeted?formatSignedCurrency(row.desvioPeriodo):'—'}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-xs tabular-nums text-emerald-700 whitespace-nowrap">
                          {formatCurrency(row.receitaMedidaPeriodo)}
                        </td>
                        <td
                          className={`py-3 px-3 text-right font-mono text-xs tabular-nums whitespace-nowrap ${
                            row.saldoCaixaPeriodo >= 0 ? 'text-emerald-700' : 'text-rose-700'
                          }`}
                        >
                          {formatSignedCurrency(row.saldoCaixaPeriodo)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-xs tabular-nums text-blue-700 whitespace-nowrap">
                          {formatCurrency(row.previstoAcumulado)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-xs tabular-nums text-slate-900 whitespace-nowrap">
                          {formatCurrency(row.realizadoAcumulado)}
                        </td>
                        <td
                          className={`py-3 pl-3 pr-6 text-right font-mono text-xs tabular-nums font-semibold whitespace-nowrap ${
                            row.desvioAcumulado >= 0 ? 'text-emerald-700' : 'text-rose-700'
                          }`}
                        >
                          {!hasUnbudgeted?formatSignedCurrency(row.desvioAcumulado):'—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          )}

          {activeTab === 'detalhado' && (
            report.items.length === 0 ? (
              <div className="px-6 py-12 text-center text-sm text-slate-500">
                Nenhum gasto discriminado encontrado para os filtros aplicados.
              </div>
            ) : (
              <>
                <div className="hidden md:block">
                  <table className="w-full table-fixed text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                        <th className="w-[78px] py-3 pl-4 pr-2">Data</th>
                        <th className="w-[98px] py-3 px-2">Classificação</th>
                        <th className="w-[15%] py-3 px-2">Obra / CC</th>
                        <th className="hidden xl:table-cell w-[14%] py-3 px-2">Natureza</th>
                        <th className="py-3 px-2">Discriminação e Doc.</th>
                        <th className="w-[82px] py-3 px-2 text-right">Qtd. / Un.</th>
                        <th className="w-[102px] py-3 px-2 text-right text-blue-800">Previsto</th>
                        <th className="w-[102px] py-3 pl-2 pr-4 text-right text-slate-900">Gasto</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {report.items.map((item) => {
                        const isPlanned = item.type === 'custo_previsto';
                        return (
                          <tr key={item.id} className="hover:bg-blue-50/35 transition-colors align-top">
                            <td className="py-3 pl-4 pr-2 font-mono text-[11px] tabular-nums text-slate-600 whitespace-nowrap">
                              {formatDateBR(item.date)}
                            </td>
                            <td className="py-3 px-2 text-xs">
                              <span
                                className={`font-medium leading-tight block ${
                                  isPlanned ? 'text-blue-700' : 'text-slate-900'
                                }`}
                              >
                                {isPlanned ? 'Valor Previsto' : 'Desembolso'}
                              </span>
                              <span className="mt-0.5 block text-[11px] text-slate-500 leading-tight">
                                {item.status}
                              </span>
                            </td>
                            <td className="py-3 px-2 min-w-0">
                              <div
                                className="font-medium text-slate-900 truncate"
                                title={`${item.obraCode} ${item.obraName}`}
                              >
                                <span className="font-mono text-slate-500 mr-1">
                                  {item.obraCode}
                                </span>
                                {item.obraName}
                              </div>
                              <div
                                className="text-[11px] text-slate-500 font-mono truncate"
                                title={`${item.ccCode} · ${item.ccName}`}
                              >
                                {item.ccCode} · {item.ccName}
                              </div>
                            </td>
                            <td className="hidden xl:table-cell py-3 px-2 text-xs text-slate-700 leading-snug break-words">
                              {item.category}
                            </td>
                            <td className="py-3 px-2 min-w-0">
                              <div
                                className="text-xs font-medium text-slate-900 truncate"
                                title={item.description}
                              >
                                {item.description}
                              </div>
                              <div
                                className="mt-0.5 text-[11px] text-slate-500 truncate"
                                title={`${item.supplierOrClient} · ${item.documentNumber}`}
                              >
                                {item.supplierOrClient} ·{' '}
                                <span className="font-mono">{item.documentNumber}</span>
                              </div>
                              <div className="xl:hidden mt-0.5 text-[11px] text-slate-600 truncate">
                                {item.category}
                              </div>
                            </td>
                            <td className="py-3 px-2 text-right whitespace-nowrap">
                              {item.quantity !== undefined ? (
                                <div>
                                  <span className="font-mono text-[11px] tabular-nums font-medium text-slate-900">
                                    {formatQuantity(item.quantity)} {item.unit || 'un'}
                                  </span>
                                  {item.unitPrice !== undefined && (
                                    <span className="block font-mono text-[10px] tabular-nums text-slate-500">
                                      {formatCurrency(item.unitPrice)}/{item.unit || 'un'}
                                    </span>
                                  )}
                                </div>
                              ) : item.unit ? (
                                <span className="font-mono text-[11px] text-slate-600">{item.unit}</span>
                              ) : (
                                <span className="text-xs text-slate-400">—</span>
                              )}
                            </td>
                            <td className="py-3 px-2 text-right font-mono text-xs tabular-nums font-semibold text-blue-700 whitespace-nowrap">
                              {isPlanned ? formatCurrency(item.amount) : <span className="text-slate-300 font-normal">—</span>}
                            </td>
                            <td className="py-3 pl-2 pr-4 text-right font-mono text-xs tabular-nums font-semibold text-slate-950 whitespace-nowrap">
                              {!isPlanned ? formatCurrency(item.amount) : <span className="text-slate-300 font-normal">—</span>}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot>
                      <tr className="border-t border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-900">
                        <td className="py-3 pl-4 pr-2" colSpan={5}>
                          <span className="inline-block">
                            Totais ({report.items.length}{' '}
                            {report.items.length === 1 ? 'lançamento' : 'lançamentos'}) · Saldo (Previsto − Gasto):{' '}
                            <span
                              className={`font-mono ${
                                filteredItemsTotals.previsto - filteredItemsTotals.realizado >= 0
                                  ? 'text-emerald-700'
                                  : 'text-rose-700'
                              }`}
                            >
                              {formatSignedCurrency(
                                filteredItemsTotals.previsto - filteredItemsTotals.realizado
                              )}
                            </span>
                          </span>
                        </td>
                        <td className="hidden xl:table-cell py-3 px-2" />
                        <td className="py-3 px-2 text-right font-mono tabular-nums text-blue-700 whitespace-nowrap">
                          {formatCurrency(filteredItemsTotals.previsto)}
                        </td>
                        <td className="py-3 pl-2 pr-4 text-right font-mono tabular-nums text-slate-950 whitespace-nowrap">
                          {formatCurrency(filteredItemsTotals.realizado)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>

                <div className="md:hidden divide-y divide-slate-100">
                  {report.items.map((item) => {
                    const isPlanned = item.type === 'custo_previsto';
                    return (
                      <div key={item.id} className="px-4 py-3.5 space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-slate-900 break-words">
                              {item.description}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {formatDateBR(item.date)} · {item.category}
                            </p>
                          </div>
                          <span
                            className={`font-mono text-xs tabular-nums font-semibold shrink-0 ${
                              isPlanned ? 'text-blue-700' : 'text-slate-950'
                            }`}
                          >
                            {formatCurrency(item.amount)}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
                          <span className="truncate max-w-[65%]">
                            {item.obraCode} {item.obraName} · {item.supplierOrClient}
                          </span>
                          <span>{isPlanned ? 'Previsto' : `Gasto (${item.status})`}</span>
                        </div>
                      </div>
                    );
                  })}
                  <div className="bg-slate-50/80 px-4 py-3 text-xs font-semibold text-slate-900 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200">
                    <span>Total ({report.items.length})</span>
                    <span className="font-mono tabular-nums">
                      Gasto: {formatCurrency(filteredItemsTotals.realizado)}
                    </span>
                  </div>
                </div>
              </>
            )
          )}
        </div>
      </section>
    </div>
  );
}


