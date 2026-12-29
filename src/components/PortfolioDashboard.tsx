import {useFinancialYear} from './FinancialYear';
import {usePortfolioFinancialData} from './usePortfolioFinancialData';
import {portfolioFinancialView,grossMeasured} from '../utils/portfolioFinancialView';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BarChart2,
  CheckCircle2,
  Download,
  FileText,
  Loader2,
  Minus,
  Plus,
  Search,
  Frown,
  Smile,
} from 'lucide-react';
import type { Lancamento, LancamentoType, Obra, ObraStatus } from '../types/construction';
import {
  computeCategoryBreakdown,
  computeExpenseReport,
  computeMonthlyBillingSeries,
  computeObraSummary,
  computePortfolioCostTimeline,
  computePortfolioKpiMetrics,
  computePortfolioSummary,
  formatCompactCurrency,
  formatCurrency,
  formatDateBR,
  formatPercent,
  formatQuantity,
  formatSignedCurrency,
  getCriticalCostCenters,
} from '../utils/finance';
import { CostEvolutionChart } from './CostEvolutionChart';
import { CategoryBreakdownChart, MonthlyBillingChart } from './InteractiveCharts';
import { ObraBudgetRechartsCard } from './ObraBudgetRechartsCard';
import { PortfolioKpiSection } from './PortfolioKpiSection';
import { exportConsolidatedReportToPdf } from '../utils/pdfReport';
import { formatBackupByteSize, type ExportBackupResult } from '../utils/backupExport';

interface PortfolioDashboardProps {
  obras: Obra[];
  customCategories?: string[];
  onSelectObra: (obraId: string) => void;
  onNewObra: () => void;
  onNewEntry: (obraId?: string) => void;
  onNewPlannedCost: (obraId?: string) => void;
  onNewMeasurement: () => void;
  onToggleEntryStatus?: (obraId: string, entry: Lancamento) => Promise<void>;
  onViewLedger: () => void;
  onViewReports: () => void;
  onOpenSettings?: () => void;
  onExportBackupJson?: () => ExportBackupResult;
}

type ResultFilter = 'todas' | 'lucro' | 'prejuizo';
type SortOption = 'impacto' | 'lucro_desc' | 'nome_asc';
type LedgerTab = 'todos' | LancamentoType;
type BottomPanelTab = 'discriminados' | 'fornecedores';

export function PortfolioDashboard({
  obras,
  customCategories = [],
  onSelectObra,
  onNewObra,
  onNewEntry,
  onNewPlannedCost,
  onNewMeasurement,
  onToggleEntryStatus,
  onViewLedger,
  onViewReports,
  onOpenSettings,
  onExportBackupJson,
}: PortfolioDashboardProps) {
  // Multi-obra global dashboard scope
  const year=useFinancialYear();
  const {cashRows,fiscalRows,cashError,financialReady}=usePortfolioFinancialData(obras);
  const [basis,setBasis]=useState<'cash'|'competencia'>('cash');
  const [scopeObraId, setScopeObraId] = useState<string>('todas');
  const [scopeStatus, setScopeStatus] = useState<'todos' | ObraStatus>('todos');

  // Table & Ledger controls
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<ResultFilter>('todas');
  const [sortBy, setSortBy] = useState<SortOption>('impacto');

  const [bottomTab, setBottomTab] = useState<BottomPanelTab>('discriminados');
  const [ledgerType, setLedgerType] = useState<LedgerTab>('todos');
  const [ledgerSearch, setLedgerSearch] = useState('');
  const [bottomObraId, setBottomObraId] = useState('todas');
  const [showAllEntries, setShowAllEntries] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [pdfError, setPdfError] = useState('');
  const [backupNotice, setBackupNotice] = useState('');

  const costCurveChartRef = useRef<HTMLDivElement>(null);
  const billingChartRef = useRef<HTMLDivElement>(null);
  const rechartsComparisonRef = useRef<HTMLDivElement>(null);
  const categoryChartRef = useRef<HTMLDivElement>(null);

  // Scoped obras driving ALL dashboard KPIs, charts, alerts, and tables
  const scopedObras = useMemo(() => {
    return obras.filter((obra) => {
      if (scopeObraId !== 'todas' && obra.id !== scopeObraId) return false;
      if (scopeStatus !== 'todos' && obra.status !== scopeStatus) return false;
      return true;
    });
  }, [obras, scopeObraId, scopeStatus]);

  const rawScopeObras = useMemo(
    () => (scopedObras.length > 0 || scopeObraId !== 'todas' || scopeStatus !== 'todos' ? scopedObras : obras),
    [scopedObras, obras, scopeObraId, scopeStatus]
  );

  const cashMode=basis==='cash';
  const effectiveScopeObras=useMemo(()=>rawScopeObras.map(o=>portfolioFinancialView(o,cashRows.filter(r=>r.obra_id===o.id),fiscalRows,cashMode,year)),[cashMode,rawScopeObras,cashRows,fiscalRows,year]);
  const portfolio = useMemo(() => computePortfolioSummary(effectiveScopeObras),[effectiveScopeObras]);
  const portfolioKpis = useMemo(() => computePortfolioKpiMetrics(effectiveScopeObras),[effectiveScopeObras]);

  const selectedBottomObraId = effectiveScopeObras.some(o => o.id === bottomObraId) ? bottomObraId : 'todas';
  const bottomObras = useMemo(() => effectiveScopeObras.filter(o => selectedBottomObraId === 'todas' || o.id === selectedBottomObraId), [effectiveScopeObras, selectedBottomObraId]);
  const executiveReport = useMemo(
    () => computeExpenseReport(bottomObras, {}),
    [bottomObras]
  );

  const obrasWithSummaries = useMemo(
    () =>
      effectiveScopeObras.map((obra) => ({
        obra,
        summary: computeObraSummary(obra),
      })),
    [effectiveScopeObras,cashMode]
  );

  const budgetedObras=useMemo(()=>obrasWithSummaries.filter(({summary})=>summary.totalPrevisto>0).map(({obra})=>obra),[obrasWithSummaries]);
  const hasUnbudgeted = budgetedObras.length < effectiveScopeObras.length;
  const portfolioTimeline = useMemo(() => computePortfolioCostTimeline(budgetedObras),[budgetedObras]);

  const criticalAlerts = useMemo(
    () => getCriticalCostCenters(effectiveScopeObras),
    [effectiveScopeObras]
  );

  const categoryBreakdown = useMemo(
    () => computeCategoryBreakdown(effectiveScopeObras, customCategories),
    [effectiveScopeObras, customCategories]
  );

  const billingSeries = useMemo(
    () => computeMonthlyBillingSeries(effectiveScopeObras),
    [effectiveScopeObras]
  );

  const portfolioMetaStats = useMemo(() => {
    const estouradosTotal = criticalAlerts.filter((a) => a.situacao === 'estourado').length;
    const atencaoTotal = criticalAlerts.filter((a) => a.situacao === 'atencao').length;
    return { estouradosTotal, atencaoTotal };
  }, [criticalAlerts]);

  const allLedgerEntries = useMemo(() => {
    return bottomObras
      .flatMap((obra) => {
        const ccMap = new Map(obra.costCenters.map((cc) => [cc.id, cc]));
        return obra.lancamentos.map((entry) => {
          const cc = entry.costCenterId ? ccMap.get(entry.costCenterId) : undefined;
          return {
            obraId: obra.id,
            obraCode: obra.code,
            obraName: obra.name,
            ccCode: cc?.code ?? (entry.type === 'receita' ? 'REC' : 'CC-01'),
            ccName:
              cc?.name ??
              (entry.type === 'receita' ? 'Receita / Medição' : 'Centro de Custo'),
            categoryLabel:
              entry.type === 'receita'
                ? 'Receita / Medição'
                : entry.costCategory || cc?.category || 'Geral',
            entry,
          };
        });
      })
      .sort((a, b) => b.entry.date.localeCompare(a.entry.date));
  }, [bottomObras]);

  const filteredLedgerEntries = useMemo(() => {
    const q = ledgerSearch.trim().toLowerCase();
    return allLedgerEntries.filter((row) => {
      if (ledgerType !== 'todos' && row.entry.type !== ledgerType) return false;
      if (!q) return true;
      return (
        row.entry.description.toLowerCase().includes(q) ||
        row.entry.supplierOrClient.toLowerCase().includes(q) ||
        row.entry.documentNumber.toLowerCase().includes(q) ||
        row.categoryLabel.toLowerCase().includes(q) ||
        row.obraName.toLowerCase().includes(q) ||
        row.ccCode.toLowerCase().includes(q)
      );
    });
  }, [allLedgerEntries, ledgerType, ledgerSearch]);

  const visibleLedgerEntries = useMemo(
    () => (showAllEntries ? filteredLedgerEntries : filteredLedgerEntries.slice(0, 12)),
    [filteredLedgerEntries, showAllEntries]
  );

  const ledgerTotals = useMemo(() => {
    let realizado = 0;
    let previsto = 0;
    let receita = 0;
    for (const row of filteredLedgerEntries) {
      if (row.entry.type === 'custo_realizado') realizado += row.entry.amount;
      else if (row.entry.type === 'custo_previsto') previsto += row.entry.amount;
      else receita += row.entry.amount;
    }
    return {
      realizado: Math.round(realizado * 100) / 100,
      previsto: Math.round(previsto * 100) / 100,
      receita: Math.round(receita * 100) / 100,
    };
  }, [filteredLedgerEntries]);

  const filteredObras = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = obrasWithSummaries.filter(({ obra, summary }) => {
      if (filter === 'lucro' && summary.statusResultado !== 'lucro') return false;
      if (filter === 'prejuizo' && summary.statusResultado !== 'prejuizo') return false;
      if (!q) return true;
      return (
        obra.name.toLowerCase().includes(q) ||
        obra.code.toLowerCase().includes(q) ||
        obra.client.toLowerCase().includes(q) ||
        obra.location.toLowerCase().includes(q) ||
        obra.costCenters.some(
          (cc) =>
            cc.code.toLowerCase().includes(q) ||
            cc.name.toLowerCase().includes(q)
        )
      );
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'lucro_desc') {
        return b.summary.resultadoRealizado - a.summary.resultadoRealizado;
      }
      if (sortBy === 'nome_asc') {
        return a.obra.name.localeCompare(b.obra.name, 'pt-BR');
      }
      return a.summary.desvioOrcamentario - b.summary.desvioOrcamentario;
    });
  }, [obrasWithSummaries, search, filter, sortBy]);

  const filteredObrasTotals = useMemo(() => {
    return filteredObras.reduce(
      (acc, { obra, summary }) => ({
        budgeted: acc.budgeted + (summary.totalPrevisto > 0 ? 1 : 0),
        variable: acc.variable + (obra.contractMode === 'variable' ? 1 : 0),
        gross: acc.gross + grossMeasured(obra),
        contrato: acc.contrato + summary.receitaContratada,
        medido: acc.medido + summary.receitaMedida,
        previsto: acc.previsto + summary.totalPrevisto,
        realizado: acc.realizado + summary.totalRealizado,
        desvio: acc.desvio + summary.desvioOrcamentario,
        resultado: acc.resultado + summary.resultadoRealizado,
      }),
      {
        budgeted: 0,
        variable: 0,
        gross: 0,
        contrato: 0,
        medido: 0,
        previsto: 0,
        realizado: 0,
        desvio: 0,
        resultado: 0,
      }
    );
  }, [filteredObras]);

  const supplierTotals = useMemo(() => {
    return executiveReport.bySupplier.reduce(
      (acc, sup) => ({
        itens: acc.itens + sup.itensCount,
        realizado: acc.realizado + sup.realizadoTotal,
        pago: acc.pago + sup.pagoTotal,
        pendente: acc.pendente + sup.pendenteTotal,
        previsto: acc.previsto + sup.previstoTotal,
      }),
      { itens: 0, realizado: 0, pago: 0, pendente: 0, previsto: 0 }
    );
  }, [executiveReport.bySupplier]);

  const hasObras = obras.length > 0;
  const targetObraForQuickAction = scopeObraId !== 'todas' ? scopeObraId : undefined;

  if (!financialReady && obras.length) {
    return <div className="surface-card p-8 text-center" role={cashError?'alert':'status'}>{cashError ? 'Não foi possível consultar as movimentações e medições: '+cashError : 'Carregando movimentações financeiras e medições…'}</div>;
  }

  return (
    <div className="space-y-6">
      {/* Executive Dashboard Header + Multi-Obra Scope Bar */}
      <section className="space-y-5">
        <div className="rounded-2xl bg-[#101b31] border border-slate-800 px-5 py-6 sm:px-7 sm:py-8 shadow-lg flex flex-col 2xl:flex-row 2xl:items-center 2xl:justify-between gap-5">
          <div>
            <p className="text-[11px] uppercase tracking-[0.22em] font-semibold text-blue-300 mb-2">Projetele · Visão executiva</p>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white text-balance">
              Dashboard Geral de Controladoria
            </h1>
            <p className="mt-2 text-sm text-slate-300 tabular-nums">
              {portfolio.totalObras}{' '}
              {portfolio.totalObras === 1 ? 'obra no painel' : 'obras no painel'}
              <span aria-hidden="true"> · </span>
              1 centro de custo único por obra
              <span aria-hidden="true"> · </span>
              <span
                className={
                  portfolioMetaStats.estouradosTotal > 0
                    ? 'font-medium text-rose-300'
                    : 'font-medium text-emerald-300'
                }
              >
                {portfolioMetaStats.estouradosTotal > 0
                  ? `${portfolioMetaStats.estouradosTotal} ${
                      portfolioMetaStats.estouradosTotal > 1
                        ? 'obras acima do orçado'
                        : 'obra acima do orçado'
                    }`
                  : hasObras
                  ? 'Orçamentos sob controle'
                  : 'Pronto para lançar obras'}
              </span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            {!hasObras && (
              <button
                type="button"
                onClick={onNewObra}
                className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-blue-700 px-4 text-xs font-semibold text-white hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="h-3.5 w-3.5" />
                Cadastrar Primeira Obra
              </button>
            )}
            <button
              type="button"
              onClick={onViewReports}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 hover:border-slate-300 hover:text-slate-950 transition-colors whitespace-nowrap shrink-0"
            >
              <BarChart2 className="h-3.5 w-3.5 text-slate-500" />
              Relatórios Gerenciais
            </button>

            {onExportBackupJson && (
              <button
                type="button"
                data-testid="portfolio-export-json-btn"
                onClick={() => {
                  setPdfError('');
                  setBackupNotice('');
                  try {
                    const result = onExportBackupJson();
                    setBackupNotice(
                      `Backup "${result.filename}" exportado (${formatBackupByteSize(result.byteSize)}).`
                    );
                  } catch (err) {
                    setPdfError(
                      err instanceof Error
                        ? err.message
                        : 'Não foi possível exportar o backup JSON.'
                    );
                  }
                }}
                className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 hover:border-slate-300 hover:text-slate-950 transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5 text-slate-500" />
                Backup JSON
              </button>
            )}

            {hasObras && (
              <button
                type="button"
                data-testid="portfolio-export-pdf-btn"
                disabled={exportingPdf}
                onClick={async () => {
                  if (exportingPdf) return;
                  setPdfError('');
                  setExportingPdf(true);
                  try {
                    const scopeObra =
                      scopeObraId !== 'todas'
                        ? obras.find((o) => o.id === scopeObraId)
                        : undefined;
                    const scopeDesc = scopeObra
                      ? `${scopeObra.code} - ${scopeObra.name}`
                      : scopeStatus !== 'todos'
                      ? `Obras (${scopeStatus})`
                      : `Todas as Obras (${effectiveScopeObras.length})`;
                    await exportConsolidatedReportToPdf({
                      obras: effectiveScopeObras,
                      customCategories,
                      scopeLabel: scopeDesc,
                      chartTargets: [
                        {
                          element: costCurveChartRef.current,
                          title: 'Evolução mensal das obras com orçamento',
                          subtitle: 'Curva S comparando Valor Previsto e Valor Gasto.',
                        },
                        {
                          element: categoryChartRef.current,
                          title: hasUnbudgeted ? 'Custos realizados por natureza' : 'Custos por Natureza: Valor Previsto vs. Valor Gasto',
                          subtitle: 'Distribuição dos custos por natureza no escopo.',
                        },
                        {
                          element: billingChartRef.current,
                          title: 'Gráfico de Receita vs. Custo Mensal',
                          subtitle: cashMode?'Recebimentos líquidos e pagamentos por baixa.':'Medições e custos registrados.',
                        },
                        {
                          element: rechartsComparisonRef.current,
                          title: 'Comparativo por Obra (Recharts)',
                          subtitle: 'Contrato global, custos previstos no exercício e pagamentos realizados.',
                        },
                      ],
                    });
                  } catch (err) {
                    setPdfError(
                      err instanceof Error
                        ? err.message
                        : 'Não foi possível gerar o PDF do painel.'
                    );
                  } finally {
                    setExportingPdf(false);
                  }
                }}
                className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-60 disabled:cursor-wait transition-colors whitespace-nowrap shrink-0"
              >
                {exportingPdf ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <FileText className="h-3.5 w-3.5" />
                )}
                {exportingPdf ? 'Gerando PDF...' : 'Exportar PDF'}
              </button>
            )}

            <div className="inline-flex h-10 items-center rounded-lg border border-slate-200 bg-white p-1">
              <button
                type="button"
                onClick={() => (hasObras ? onNewMeasurement() : onNewObra())}
                title={hasObras ? 'Registrar receita / medição' : 'Cadastre uma obra primeiro'}
                className="inline-flex h-8 items-center gap-1 rounded-md px-2.5 text-xs font-medium text-emerald-700 hover:bg-emerald-50 transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="h-3.5 w-3.5" />
                Receita
              </button>
              <span className="h-4 w-px bg-slate-200" aria-hidden="true" />
              <button
                type="button"
                onClick={() =>
                  hasObras ? onNewPlannedCost(targetObraForQuickAction) : onNewObra()
                }
                title={hasObras ? 'Registrar custo no Valor Previsto (não altera o Valor Global do Contrato)' : 'Cadastre uma obra primeiro'}
                className="inline-flex h-8 items-center gap-1 rounded-md px-2.5 text-xs font-medium text-blue-700 hover:bg-blue-50 transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="h-3.5 w-3.5" />
                Valor Previsto
              </button>
              <span className="h-4 w-px bg-slate-200" aria-hidden="true" />
              <button
                type="button"
                onClick={() => (hasObras ? onNewEntry(targetObraForQuickAction) : onNewObra())}
                title={hasObras ? 'Registrar custo efetivo no Valor Gasto' : 'Cadastre uma obra primeiro'}
                className="inline-flex h-8 items-center gap-1 rounded-md bg-blue-50 px-2.5 text-xs font-semibold text-blue-800 hover:bg-blue-100 transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="h-3.5 w-3.5" />
                Valor Gasto
              </button>
            </div>
          </div>
        </div>

        {/* Global Dashboard Scope Filter Bar (Multi-Obra Controller) */}
        <div className="rounded-xl surface-card px-5 py-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-xs font-semibold text-slate-700">
              Escopo:
            </span>
            <select
              aria-label="Filtrar todo o dashboard por obra"
              value={scopeObraId}
              onChange={(e) => setScopeObraId(e.target.value)}
              className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-900 focus:border-blue-700 focus:outline-none max-w-xs"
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

            <select
              aria-label="Filtrar todo o dashboard por situação da obra"
              value={scopeStatus}
              onChange={(e) => setScopeStatus(e.target.value as 'todos' | ObraStatus)}
              className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-700 focus:border-blue-700 focus:outline-none"
            >
              <option value="todos">Todas as Situações</option>
              <option value="Em Andamento">Em Andamento</option>
              <option value="Planejamento">Planejamento</option>
              <option value="Concluída">Concluída</option>
              <option value="Pausada">Pausada</option>
            </select>

            {(scopeObraId !== 'todas' || scopeStatus !== 'todos') && (
              <button
                type="button"
                onClick={() => {
                  setScopeObraId('todas');
                  setScopeStatus('todos');
                }}
                className="text-xs font-medium text-blue-700 hover:underline whitespace-nowrap px-1"
              >
                Limpar escopo
              </button>
            )}
          </div>

          <span className="text-xs text-slate-500 font-mono tabular-nums">
            Exibindo {effectiveScopeObras.length} de {obras.length}{' '}
            {obras.length === 1 ? 'obra' : 'obras'}
          </span>
        </div>

        {pdfError && (
          <div
            role="alert"
            className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs text-rose-700 flex items-center justify-between gap-2"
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

        {backupNotice && (
          <div
            role="status"
            className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs text-emerald-800 flex items-center justify-between gap-2"
          >
            <span>{backupNotice}</span>
            <button
              type="button"
              onClick={() => setBackupNotice('')}
              className="font-medium underline shrink-0"
            >
              Fechar
            </button>
          </div>
        )}
      </section>

      {/* Primary 4-Column Executive KPI Matrix + Composição & Fluxo */}
      {cashError&&<p role="alert">Não foi possível carregar o caixa importado: {cashError}</p>}
      {hasObras&&<section className="surface-card p-4 flex flex-wrap gap-3 items-center"><label className="font-semibold">Base dos indicadores <select className="ml-2 rounded border p-1" value={basis} onChange={e=>setBasis(e.target.value==='cash'?'cash':'competencia')}><option value="cash">Caixa realizado</option><option value="competencia">Competência / medições</option></select></label>{cashMode&&<p className="text-sm text-slate-600">Exercício financeiro: baixas por ano; vencimentos em aberto separados. O valor global do contrato não é receita anual. Valores realizados usam datas de baixa. O caixa combina baixas importadas e manuais; coincidências por documento e valor, ou por data, contraparte e valor, são contadas uma vez. Recebimento não é medição; contrato menos pagamentos não é lucro. Valores em aberto no gráfico são apresentados por vencimento quando disponível.</p>}{!cashMode&&<p className="text-sm text-slate-600">Medições por competência ou emissão fiscal quando disponível; custos importados mantêm a data de baixa.</p>}</section>}
      {hasObras&&<section className="grid grid-cols-2 lg:grid-cols-4 gap-3">{[['Faturamento bruto (competência)',portfolioKpis.receitaMedida],['Recebido (baixa)',portfolioKpis.receitaRecebida],['Pago (baixa)',portfolioKpis.custoPago],['A receber (vencimento)',portfolioKpis.receitaAReceber]].map(([label,value])=><div key={String(label)} className="surface-card p-4"><p className="text-xs text-slate-600 font-semibold">{label}</p><p className="text-xl font-bold tabular-nums mt-2">{formatCurrency(Number(value))}</p></div>)}</section>}
      <PortfolioKpiSection
        metrics={portfolioKpis} cashMode={cashMode} annual={year!=='all'}
        onViewReports={onViewReports}
        onViewLedger={onViewLedger}
      />

      <div className="grid grid-cols-1 2xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] gap-5 items-stretch">
      {/* 1. Evolução Mensal: Valor Previsto vs. Valor Gasto */}
      <div ref={costCurveChartRef} className="min-w-0 [&>.surface-card]:h-full" data-pdf-chart="portfolio-cost-curve">
        {budgetedObras.length ? <CostEvolutionChart
          timelineOverride={portfolioTimeline}
          title="Evolução Mensal: Valor Previsto vs. Valor Gasto"
          subtitle={hasUnbudgeted ? 'Comparação exclusiva das obras com orçamento cadastrado.' : 'Curva mensal e acumulada comparando valor previsto e valor gasto.'}
        /> : <section className="surface-card p-6"><h2 className="font-semibold">Controle orçamentário</h2><p className="mt-2 text-sm text-slate-600">Sem orçamento de custos cadastrado neste escopo. Acompanhe a evolução dos recebimentos e gastos no gráfico mensal abaixo.</p></section>}
      </div>

      {/* 2. Custos por Natureza: Valor Previsto vs. Valor Gasto */}
      <div ref={categoryChartRef} className="min-w-0 [&>.surface-card]:h-full" data-pdf-chart="portfolio-category-breakdown">
        <CategoryBreakdownChart
          items={categoryBreakdown}
          customCategories={customCategories}
          totalGlobalBudget={hasUnbudgeted?undefined:portfolio.custoTotalPrevisto}
          actualOnly={hasUnbudgeted}
          onQuickAction={() =>
            hasObras ? onNewEntry(targetObraForQuickAction) : onNewObra()
          }
          onOpenSettings={onOpenSettings}
          actionLabel={hasObras ? '+ Valor Gasto' : '+ Nova Obra'}
        />
      </div>

      </div>

      {/* 3. Gráfico de Receita vs. Custo Mensal */}
      <div ref={billingChartRef} data-pdf-chart="portfolio-monthly-billing">
        <MonthlyBillingChart
          series={billingSeries} cashMode={cashMode}
          onAddMeasurement={() => (hasObras ? onNewMeasurement() : onNewObra())}
        />
      </div>

      {/* Comparativo Multi-Obra (Custos, Orçamento Previsto e Receita por Obra) */}
      <div ref={rechartsComparisonRef} data-pdf-chart="portfolio-recharts-budget">
        <ObraBudgetRechartsCard
          obrasWithSummaries={obrasWithSummaries}
          cashMode={cashMode}
          onSelectObra={onSelectObra}
          onNewObra={onNewObra}
        />
      </div>

      {/* Radar de Desvios Orçamentários */}
      <section
        aria-label="Radar de desvios por obra e centro de custo"
        className="rounded-xl surface-card flex flex-col overflow-hidden"
      >
          <div className="flex items-start justify-between gap-2 border-b border-slate-200 px-6 py-5">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Radar de Desvios Orçamentários
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Somente obras e centros de custo com orçamento cadastrado.
              </p>
            </div>
            <span className="font-mono text-xs font-semibold text-slate-600 tabular-nums shrink-0 mt-0.5">
              {criticalAlerts.length}{' '}
              {criticalAlerts.length === 1 ? 'alerta' : 'alertas'}
            </span>
          </div>

          {criticalAlerts.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center px-6 py-10 text-center">
              <CheckCircle2 className="h-8 w-8 text-emerald-600 mb-2" />
              <p className="text-sm font-semibold text-slate-900">
                {budgetedObras.length ? 'Nenhum centro de custo em risco' : 'Não aplicável — sem orçamento cadastrado'}
              </p>
              <p className="mt-1 text-xs text-slate-500 max-w-xs">
                {budgetedObras.length ? 'Nenhum centro de custo com orçamento está acima de 90% do previsto.' : 'Obras por medição sem orçamento não são classificadas como estouro.'}
              </p>
            </div>
          ) : (
            <div className="flex-1 divide-y divide-slate-100 overflow-y-auto max-h-[412px]">
              {criticalAlerts.slice(0, 8).map((alert) => {
                const isOverrun = alert.situacao === 'estourado';
                return (
                  <button
                    key={`${alert.obraId}-${alert.costCenterId}`}
                    type="button"
                    onClick={() => onSelectObra(alert.obraId)}
                    className="w-full text-left px-5 py-3 hover:bg-slate-50/90 transition-colors flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-xs">
                        <span className="font-mono text-slate-500 shrink-0">
                          {alert.obraCode}
                        </span>
                        <span className="text-slate-600 truncate">
                          {alert.obraName}
                        </span>
                      </div>
                      <p className="mt-0.5 text-sm font-medium text-slate-900 truncate">
                        <span className="font-mono text-xs text-slate-500 mr-1.5">
                          {alert.ccCode}
                        </span>{' '}
                        {alert.ccName}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-slate-500 font-mono tabular-nums">
                        <span className="whitespace-nowrap">
                          Prev: {formatCompactCurrency(alert.previsto)}
                        </span>
                        <span className="whitespace-nowrap">
                          Real: {formatCompactCurrency(alert.realizado)}
                        </span>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <span
                        className={`inline-flex items-center gap-1 text-xs font-semibold whitespace-nowrap ${
                          isOverrun ? 'text-rose-700' : 'text-amber-700'
                        }`}
                      >
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                        {isOverrun ? 'Estourado' : 'Atenção'}
                      </span>
                      <p
                        className={`mt-0.5 font-mono text-xs font-semibold tabular-nums whitespace-nowrap ${
                          alert.desvio < 0 ? 'text-rose-700' : 'text-amber-700'
                        }`}
                      >
                        {formatSignedCurrency(alert.desvio)}
                      </p>
                      <p className="text-[11px] font-mono tabular-nums text-slate-500 whitespace-nowrap">
                        {formatPercent(alert.percentualExecutado)} {cashMode ? 'do orçamento já pago' : 'do orçamento consumido'}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {criticalAlerts.length > 0 && (
            <div className="border-t border-slate-100 bg-slate-50/60 px-6 py-2.5 text-xs text-slate-500 flex items-center justify-between">
              <span>
                {portfolioMetaStats.estouradosTotal} estourados · {portfolioMetaStats.atencaoTotal} em atenção
              </span>
              <span>Clique para abrir a obra</span>
            </div>
          )}
        </section>

      {/* Multi-Obra Management Table */}
      <section className="rounded-xl surface-card overflow-hidden">
        <div className="border-b border-slate-200 px-6 py-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Controle de Múltiplas Obras: Centro de Custo Único, Previsto × Realizado e Receita
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Contratos fixos e obras por medição são apurados separadamente; orçamento e desvio só onde há orçamento cadastrado.
            </p>
          </div>
          <span className="font-mono text-xs text-slate-500 tabular-nums shrink-0">
            Exibindo {filteredObras.length} de {effectiveScopeObras.length}
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/70 px-6 py-3.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                aria-label="Buscar obra por nome, código, cliente ou centro de custo"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar obra, código, CC ou cliente..."
                className="h-9 w-64 rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none"
              />
            </div>

            <select
              aria-label="Ordenar obras"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-700 focus:border-blue-700 focus:outline-none"
            >
              <option value="impacto">Ordenar: Maior Desvio</option>
              <option value="lucro_desc">Ordenar: Maior Saldo</option>
              <option value="nome_asc">Ordenar: Nome (A–Z)</option>
            </select>
          </div>

          <div className="flex items-center gap-1 rounded-lg bg-slate-200/70 p-1">
            <button
              type="button"
              onClick={() => setFilter('todas')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-all duration-200 ease-out whitespace-nowrap shrink-0 ${
                filter === 'todas'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Todas ({effectiveScopeObras.length})
            </button>
            <button
              type="button"
              onClick={() => setFilter('lucro')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-all duration-200 ease-out whitespace-nowrap shrink-0 ${
                filter === 'lucro'
                  ? 'bg-white text-emerald-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Saldo Positivo ({portfolio.obrasEmLucro})
            </button>
            <button
              type="button"
              onClick={() => setFilter('prejuizo')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-all duration-200 ease-out whitespace-nowrap shrink-0 ${
                filter === 'prejuizo'
                  ? 'bg-white text-rose-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Saldo Negativo ({portfolio.obrasEmPrejuizo})
            </button>
          </div>
        </div>

        <div key={filter} className="tab-panel-enter">
          {filteredObras.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <p className="text-sm font-medium text-slate-900">
                {!hasObras
                  ? 'Nenhuma obra cadastrada ainda'
                  : 'Nenhuma obra corresponde aos filtros aplicados'}
              </p>
              <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto">
                {!hasObras
                  ? 'Cadastre sua primeira obra com centro de custo único e orçamento previsto para começar a acompanhar KPIs, gráficos e desvios.'
                  : 'Ajuste o termo de busca ou selecione outro filtro acima.'}
              </p>
              {!hasObras ? (
                <button
                  type="button"
                  onClick={onNewObra}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800 transition-colors whitespace-nowrap"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Cadastrar Primeira Obra
                </button>
              ) : (
                (search.trim() !== '' || filter !== 'todas') && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearch('');
                      setFilter('todas');
                    }}
                    className="mt-3 text-xs font-medium text-blue-700 hover:underline"
                  >
                    Limpar filtros
                  </button>
                )
              )}
            </div>
          ) : (
            <>
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full min-w-[1150px] table-fixed text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                      <th className="py-3 pl-4 pr-2">Obra e Centro de Custo Único</th>
                      <th className="w-[150px] py-3 px-3 text-right">Contrato / medição</th>
                      <th className="w-[150px] py-3 px-3 text-right">Previsto</th>
                      <th className="w-[145px] py-3 px-3 text-right">Valor Gasto</th>
                      <th className="w-[160px] py-3 px-3 text-right">Saldo orçado</th>
                      <th className="w-[180px] py-3 px-3 text-right">{cashMode ? 'Lucro' : 'Apuração'}</th>
                      <th className="w-[155px] py-3 pl-2 pr-4 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {filteredObras.map(({ obra, summary }) => {
                      const isProfit = summary.statusResultado === 'lucro';
                      const isLoss = summary.statusResultado === 'prejuizo';
                      const primaryCc = obra.costCenters[0];
                      const hasBudget=summary.totalPrevisto>0;
                      return (
                        <tr
                          key={obra.id}
                          className="hover:bg-blue-50/35 transition-colors align-top"
                        >
                          <td className="py-3 pl-4 pr-2 min-w-0">
                            <button
                              type="button"
                              onClick={() => onSelectObra(obra.id)}
                              className="text-left group block w-full min-w-0"
                            >
                              <div
                                className="text-sm font-semibold text-slate-900 group-hover:text-blue-700 transition-colors truncate"
                                title={obra.name}
                              >
                                {obra.name}
                              </div>
                              <div
                                className="text-[11px] text-slate-500 mt-0.5 truncate"
                                title={`${obra.code} · ${obra.client}${primaryCc ? ` · ${primaryCc.code} — ${primaryCc.name}` : ''}`}
                              >
                                <span className="font-mono">{obra.code}</span>
                                <span aria-hidden="true"> · </span>
                                <span>{obra.client}</span>
                                {primaryCc && (
                                  <>
                                    <span aria-hidden="true"> · </span>
                                    <span className="font-mono font-medium text-blue-700">
                                      {primaryCc.code} — {primaryCc.name}
                                    </span>
                                  </>
                                )}
                                {hasBudget && summary.centrosEstouradosCount > 0 && (
                                  <>
                                    <span aria-hidden="true"> · </span>
                                    <span className="text-rose-700 font-medium">Estourado</span>
                                  </>
                                )}
                              </div>
                            </button>
                          </td>
                          <td className="py-3 px-3 text-right whitespace-nowrap">
                            <div className="font-mono text-xs tabular-nums text-slate-900 font-medium">
                              {obra.contractMode === 'variable' ? 'Por medição' : formatCurrency(summary.receitaContratada)}
                            </div>
                            <div className="font-mono text-[10px] tabular-nums text-emerald-700">
                              Medido: {formatCompactCurrency(grossMeasured(obra))}
                              {cashMode && <div>Rec.: {formatCompactCurrency(summary.receitaMedida)}</div>}
                            </div>
                          </td>
                          <td className="py-3 px-3 text-right font-mono text-xs tabular-nums font-semibold text-blue-700 whitespace-nowrap">
                            {hasBudget ? formatCurrency(summary.totalPrevisto) : '—'}
                          </td>
                          <td className="py-3 px-3 text-right whitespace-nowrap">
                            <div className="font-mono text-xs tabular-nums font-semibold text-slate-950">
                              {formatCurrency(summary.totalRealizado)}
                            </div>
                            <div className="font-mono text-[10px] tabular-nums text-slate-500">
                              {hasBudget ? <span>{formatPercent(summary.percentualOrcamentoConsumido)} {cashMode ? 'do orçamento já pago' : 'do orçamento consumido'}</span> : 'Sem orçamento cadastrado'}
                            </div>
                          </td>
                          <td
                            className={`py-3 px-3 text-right font-mono text-xs tabular-nums font-semibold whitespace-nowrap ${
                              !hasBudget ? 'text-slate-500' : summary.desvioOrcamentario >= 0
                                ? 'text-emerald-700'
                                : 'text-rose-700'
                            }`}
                          >
                            {hasBudget ? formatSignedCurrency(summary.desvioOrcamentario) : '—'}
                          </td>
                          <td className="py-3 px-3 text-right whitespace-nowrap">
                            <div className="inline-flex flex-col items-end">
                              <span
                                className={`inline-flex items-center gap-1 font-mono text-xs tabular-nums font-semibold ${
                                  isProfit
                                    ? 'text-emerald-700'
                                    : isLoss
                                    ? 'text-rose-700'
                                    : 'text-slate-700'
                                }`}
                              >
                                {isProfit ? (
                                  <Smile className="h-4 w-4 shrink-0 text-emerald-600" aria-label="Lucro" />
                                ) : isLoss ? (
                                  <Frown className="h-4 w-4 shrink-0 text-rose-600" aria-label="Prejuízo" />
                                ) : (
                                  <Minus className="h-3 w-3" />
                                )}
                                <span>{formatSignedCurrency(summary.resultadoRealizado)}</span>
                              </span>
                              <span className="text-[10px] font-mono tabular-nums text-slate-500 mt-0.5">
                                {(cashMode?summary.receitaMedida:grossMeasured(obra)) > 0 ? formatPercent(summary.margemRealizadaPercent) : '—'} · {obra.status}
                              </span>
                            </div>
                          </td>
                          <td className="py-3 pl-2 pr-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => onNewEntry(obra.id)}
                                title={`Lançar valor gasto em ${obra.name}`}
                                className="rounded-lg border border-blue-200 bg-blue-50/70 px-2 py-1 text-[11px] font-medium text-blue-800 hover:bg-blue-100 transition-colors whitespace-nowrap"
                              >
                                + Gasto
                              </button>
                              <button
                                type="button"
                                onClick={() => onSelectObra(obra.id)}
                                aria-label={`Abrir dashboard de ${obra.name}`}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:border-blue-700 hover:text-blue-700 transition-colors whitespace-nowrap"
                              >
                                Painel
                                <ArrowRight className="h-3 w-3" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="border-t border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-900">
                      <td className="py-3 pl-4 pr-2 truncate">
                        Total ({filteredObras.length}{' '}
                        {filteredObras.length === 1 ? 'obra' : 'obras'})
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        <div>{filteredObrasTotals.variable===filteredObras.length ? 'Por medição' : formatCurrency(filteredObrasTotals.contrato)}</div>
                        <div className="text-[10px] text-emerald-700">
                          Medido: {formatCompactCurrency(filteredObrasTotals.gross)}{cashMode && <div>Rec.: {formatCompactCurrency(filteredObrasTotals.medido)}</div>}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-blue-700 whitespace-nowrap">
                        {filteredObrasTotals.budgeted ? formatCurrency(filteredObrasTotals.previsto) : '—'}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        {formatCurrency(filteredObrasTotals.realizado)}
                      </td>
                      <td
                        className={`py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap ${
                          filteredObrasTotals.desvio >= 0
                            ? 'text-emerald-700'
                            : 'text-rose-700'
                        }`}
                      >
                        {filteredObrasTotals.budgeted ? formatSignedCurrency(filteredObrasTotals.desvio) : '—'}
                      </td>
                      <td
                        className={`py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap ${
                          filteredObrasTotals.resultado > 0
                            ? 'text-emerald-700'
                            : filteredObrasTotals.resultado < 0
                            ? 'text-rose-700'
                            : 'text-slate-800'
                        }`}
                      >
                        {formatSignedCurrency(filteredObrasTotals.resultado)}
                      </td>
                      <td className="py-3 pl-2 pr-4" />
                    </tr>
                  </tfoot>
                </table>
              </div>

              <div className="md:hidden divide-y divide-slate-100">
                {filteredObras.map(({ obra, summary }) => {
                  const isLoss = summary.statusResultado === 'prejuizo';
                  return (
                    <div key={obra.id} className="px-4 py-3.5 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => onSelectObra(obra.id)}
                          className="text-left min-w-0"
                        >
                          <p className="text-sm font-semibold text-slate-900 truncate">
                            {obra.name}
                          </p>
                          <p className="text-[11px] text-slate-500 truncate">
                            {obra.code} · {obra.client}
                          </p>
                        </button>
                        <span
                          className={`font-mono text-xs font-semibold shrink-0 ${
                            isLoss ? 'text-rose-700' : 'text-emerald-700'
                          }`}
                        >
                          <span className="inline-flex items-center gap-1">{summary.statusResultado==='lucro'?<Smile className="h-4 w-4 text-emerald-600" aria-label="Lucro"/>:isLoss?<Frown className="h-4 w-4 text-rose-600" aria-label="Prejuízo"/>:null}{formatSignedCurrency(summary.resultadoRealizado)}</span>
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-2 text-[11px]">
                        <div>
                          <span className="text-slate-500 block">Contrato / medição</span>
                          <span className="font-mono font-medium text-slate-900">
                            {obra.contractMode === 'variable' ? 'Por medição' : formatCompactCurrency(summary.receitaContratada)}<span className="block text-[10px] text-emerald-700">Medido: {formatCompactCurrency(grossMeasured(obra))}{cashMode&&<> · Rec.: {formatCompactCurrency(summary.receitaMedida)}</>}</span>
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-500 block">Previsto</span>
                          <span className="font-mono font-medium text-blue-700">
                            {summary.totalPrevisto>0?formatCompactCurrency(summary.totalPrevisto):'—'}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-500 block">Gasto</span>
                          <span className="font-mono font-medium text-slate-900">
                            {formatCompactCurrency(summary.totalRealizado)}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => onNewEntry(obra.id)}
                          className="rounded-lg border border-blue-200 bg-blue-50/70 px-2.5 py-1 text-xs font-medium text-blue-800"
                        >
                          + Gasto
                        </button>
                        <button
                          type="button"
                          onClick={() => onSelectObra(obra.id)}
                          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700"
                        >
                          Painel
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </section>

      {/* Bottom Dashboard Section: Gastos Discriminados + Curva ABC de Fornecedores */}
      <section className="rounded-xl surface-card overflow-hidden">
        <div className="border-b border-slate-200 px-6 py-5 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Gastos Discriminados e Curva ABC de Fornecedores
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Detalhamento completo de cada custo realizado, previsto e receita, além do ranking dos principais fornecedores.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => setBottomTab('discriminados')}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-all duration-200 ease-out whitespace-nowrap shrink-0 ${
                    bottomTab === 'discriminados'
                      ? 'bg-white text-slate-900 shadow-[0_1px_3px_rgba(15,23,42,0.08)]'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Gastos Discriminados ({filteredLedgerEntries.length})
                </button>
                <button
                  type="button"
                  onClick={() => setBottomTab('fornecedores')}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-all duration-200 ease-out whitespace-nowrap shrink-0 ${
                    bottomTab === 'fornecedores'
                      ? 'bg-white text-slate-900 shadow-[0_1px_3px_rgba(15,23,42,0.08)]'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Fornecedores ABC ({executiveReport.bySupplier.length})
                </button>
              </div>
              <button
                type="button"
                onClick={onViewLedger}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline whitespace-nowrap"
              >
                Livro razão completo
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 rounded-lg bg-slate-50 border border-slate-200 p-3">
            <label htmlFor="bottom-obra-filter" className="text-xs font-semibold text-slate-700">Filtrar por obra</label>
            <select id="bottom-obra-filter" value={selectedBottomObraId} onChange={e=>{setBottomObraId(e.target.value);setShowAllEntries(false)}} className="h-9 w-full sm:w-auto max-w-full rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-900">
              <option value="todas">Todas as obras do escopo</option>
              {effectiveScopeObras.map(o=><option key={o.id} value={o.id}>{o.code} — {o.name}</option>)}
            </select>
            {selectedBottomObraId!=='todas'&&<button type="button" className="text-xs font-semibold text-blue-700" onClick={()=>setBottomObraId('todas')}>Limpar filtro</button>}
          </div>

          {bottomTab === 'discriminados' && (
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  aria-label="Buscar gastos discriminados no dashboard"
                  value={ledgerSearch}
                  onChange={(e) => setLedgerSearch(e.target.value)}
                  placeholder="Buscar discriminação, fornecedor, NF ou natureza..."
                  className="h-9 w-72 rounded-lg border border-slate-300 bg-white pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
                {(
                  [
                    { id: 'todos', label: 'Todos' },
                    { id: 'custo_realizado', label: 'Valor Gasto' },
                    { id: 'custo_previsto', label: 'Valor Previsto' },
                    { id: 'receita', label: 'Receitas' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setLedgerType(tab.id)}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium transition-all duration-200 ease-out whitespace-nowrap shrink-0 ${
                      ledgerType === tab.id
                        ? 'bg-white text-slate-900 shadow-[0_1px_3px_rgba(15,23,42,0.08)]'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div key={`${bottomTab}-${ledgerType}`} className="tab-panel-enter">
          {bottomTab === 'fornecedores' ? (
            executiveReport.bySupplier.length === 0 ? (
              <div className="px-6 py-12 text-center text-sm text-slate-500">
                Lance custos realizados para visualizar o ranking ABC de fornecedores.
              </div>
            ) : (
              <>
                <div className="hidden md:block">
                  <table className="w-full table-fixed text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                        <th className="py-3 pl-4 pr-2">Curva ABC / Fornecedor ou Credor</th>
                        <th className="w-[52px] py-3 px-2 text-right">Itens</th>
                        <th className="w-[108px] py-3 px-2 text-right">Valor Gasto</th>
                        <th className="w-[104px] py-3 px-2 text-right">Pago</th>
                        <th className="w-[104px] py-3 px-2 text-right">Pendente</th>
                        <th className="w-[104px] py-3 px-2 text-right">Previsto</th>
                        <th className="w-[68px] py-3 pl-2 pr-4 text-right">% Part.</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {executiveReport.bySupplier.map((sup, idx) => (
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
                          Total ({executiveReport.bySupplier.length}{' '}
                          {executiveReport.bySupplier.length === 1 ? 'fornecedor' : 'fornecedores'})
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
                  {executiveReport.bySupplier.map((sup, idx) => (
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
                      Total ({executiveReport.bySupplier.length}{' '}
                      {executiveReport.bySupplier.length === 1 ? 'fornecedor' : 'fornecedores'})
                    </span>
                    <span className="font-mono tabular-nums">
                      Gasto: {formatCurrency(supplierTotals.realizado)}
                    </span>
                  </div>
                </div>
              </>
            )
          ) : filteredLedgerEntries.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <p className="text-sm font-medium text-slate-900">
                Nenhuma movimentação encontrada
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Ajuste os filtros acima ou registre um novo gasto realizado, previsto ou medição.
              </p>
            </div>
          ) : (
            <>
              <div className="hidden md:block">
                <table className="w-full table-fixed text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                      <th className="w-[82px] py-2.5 pl-4 pr-2">Data</th>
                      <th className="w-[106px] py-2.5 px-2">Tipo & Status</th>
                      <th className="w-[15%] py-2.5 px-2">Obra / CC</th>
                      <th className="hidden xl:table-cell w-[15%] py-2.5 px-2">Natureza</th>
                      <th className="py-2.5 px-2">Discriminação e Fornecedor</th>
                      <th className="w-[90px] py-2.5 px-2 text-right">Qtd. / Un.</th>
                      <th className="w-[112px] py-2.5 pl-2 pr-4 text-right">Valor</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {visibleLedgerEntries.map(
                      ({ obraId, obraCode, obraName, ccCode, categoryLabel, entry }) => {
                        const computedUnitPrice =
                          entry.unitPrice !== undefined
                            ? entry.unitPrice
                            : entry.quantity && entry.quantity > 0
                            ? entry.amount / entry.quantity
                            : undefined;
                        return (
                          <tr key={entry.id} className="hover:bg-blue-50/35 transition-colors align-top">
                            <td className="py-3 pl-4 pr-2 font-mono text-[11px] tabular-nums text-slate-600 whitespace-nowrap">
                              {formatDateBR(entry.date)}
                            </td>
                            <td className="py-3 px-2 text-xs">
                              <div
                                className={`font-medium leading-tight ${
                                  entry.type === 'receita'
                                    ? 'text-emerald-700'
                                    : entry.type === 'custo_previsto'
                                    ? 'text-blue-700'
                                    : 'text-slate-900'
                                }`}
                              >
                                {entry.type === 'custo_realizado'
                                  ? 'Valor Gasto'
                                  : entry.type === 'custo_previsto'
                                  ? 'Valor Previsto'
                                  : 'Receita'}
                              </div>
                              {onToggleEntryStatus && !entry.id.startsWith('imported-cash:') && entry.type !== 'custo_previsto' ? (
                                <button
                                  type="button"
                                  onClick={() => void onToggleEntryStatus(obraId, entry)}
                                  className={`mt-0.5 text-[11px] font-medium hover:underline text-left leading-tight ${
                                    entry.status === 'Pago'
                                      ? 'text-emerald-700'
                                      : 'text-amber-700'
                                  }`}
                                  title="Clique para alternar entre Pago e Pendente"
                                >
                                  {entry.status === 'Pago'
                                    ? 'Pago · Reabrir'
                                    : 'Pendente · Pagar'}
                                </button>
                              ) : (
                                <span className="mt-0.5 block text-[11px] text-slate-500 leading-tight">
                                  {entry.type === 'custo_previsto' ? 'Orçamento Prev.' : entry.status}
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-2 min-w-0">
                              <button
                                type="button"
                                onClick={() => onSelectObra(obraId)}
                                className="text-xs font-medium text-blue-700 hover:underline text-left block truncate max-w-full"
                                title={`${obraCode} ${obraName}`}
                              >
                                <span className="font-mono text-slate-500 mr-1">{obraCode}</span>
                                {obraName}
                              </button>
                              <div className="font-mono text-[11px] text-slate-500 truncate">
                                {ccCode}
                              </div>
                            </td>
                            <td className="hidden xl:table-cell py-3 px-2 text-xs text-slate-700 leading-snug break-words">
                              {categoryLabel}
                            </td>
                            <td className="py-3 px-2 min-w-0">
                              <div
                                className="text-xs font-medium text-slate-900 truncate"
                                title={entry.description}
                              >
                                {entry.description}
                              </div>
                              <div
                                className="mt-0.5 text-[11px] text-slate-500 truncate"
                                title={`${entry.supplierOrClient} · ${entry.documentNumber}`}
                              >
                                {entry.supplierOrClient} ·{' '}
                                <span className="font-mono">{entry.documentNumber}</span>
                              </div>
                              <div className="xl:hidden mt-0.5 text-[11px] text-slate-600 truncate">
                                {categoryLabel}
                              </div>
                            </td>
                            <td className="py-3 px-2 text-right whitespace-nowrap">
                              {entry.type !== 'receita' && entry.quantity !== undefined ? (
                                <div>
                                  <span className="font-mono text-[11px] tabular-nums font-medium text-slate-900">
                                    {formatQuantity(entry.quantity)} {entry.unit || 'un'}
                                  </span>
                                  {computedUnitPrice !== undefined && (
                                    <span className="block font-mono text-[10px] tabular-nums text-slate-500">
                                      {formatCurrency(computedUnitPrice)}/{entry.unit || 'un'}
                                    </span>
                                  )}
                                </div>
                              ) : entry.type !== 'receita' && entry.unit ? (
                                <span className="font-mono text-[11px] text-slate-600">{entry.unit}</span>
                              ) : (
                                <span className="text-xs text-slate-400">—</span>
                              )}
                            </td>
                            <td
                              className={`py-3 pl-2 pr-4 text-right font-mono text-xs tabular-nums font-semibold whitespace-nowrap ${
                                entry.type === 'receita'
                                  ? 'text-emerald-700'
                                  : entry.type === 'custo_previsto'
                                  ? 'text-blue-700'
                                  : 'text-slate-900'
                              }`}
                            >
                              {entry.type === 'receita'
                                ? `+${formatCurrency(entry.amount)}`
                                : entry.type === 'custo_previsto'
                                ? formatCurrency(entry.amount)
                                : `-${formatCurrency(entry.amount)}`}
                            </td>
                          </tr>
                        );
                      }
                    )}
                  </tbody>
                  <tfoot>
                    <tr className="border-t border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-900">
                      <td className="py-3 pl-4 pr-4" colSpan={7}>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <span>
                              Subtotal ({filteredLedgerEntries.length}{' '}
                              {filteredLedgerEntries.length === 1 ? 'registro' : 'registros'})
                            </span>
                            <span className="font-normal text-slate-600">
                              Valor Gasto:{' '}
                              <strong className="font-mono text-slate-900">
                                {formatCurrency(ledgerTotals.realizado)}
                              </strong>{' '}
                              · Valor Previsto:{' '}
                              <strong className="font-mono text-blue-700">
                                {formatCurrency(ledgerTotals.previsto)}
                              </strong>{' '}
                              · Receitas:{' '}
                              <strong className="font-mono text-emerald-700">
                                {formatCurrency(ledgerTotals.receita)}
                              </strong>
                            </span>
                          </div>
                          {filteredLedgerEntries.length > 12 && (
                            <button
                              type="button"
                              onClick={() => setShowAllEntries((prev) => !prev)}
                              className="font-medium text-blue-700 hover:underline whitespace-nowrap"
                            >
                              {showAllEntries
                                ? 'Recolher lista'
                                : `Mostrar todos (${filteredLedgerEntries.length})`}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>

              <div className="md:hidden divide-y divide-slate-100">
                {visibleLedgerEntries.map(
                  ({ obraId, obraCode, obraName, ccCode, categoryLabel, entry }) => (
                    <div key={entry.id} className="px-4 py-3.5 space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-900 break-words">
                            {entry.description}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {formatDateBR(entry.date)} · {categoryLabel}
                          </p>
                        </div>
                        <span
                          className={`font-mono text-xs tabular-nums font-semibold shrink-0 ${
                            entry.type === 'receita'
                              ? 'text-emerald-700'
                              : entry.type === 'custo_previsto'
                              ? 'text-blue-700'
                              : 'text-slate-900'
                          }`}
                        >
                          {entry.type === 'receita'
                            ? `+${formatCurrency(entry.amount)}`
                            : entry.type === 'custo_previsto'
                            ? formatCurrency(entry.amount)
                            : `-${formatCurrency(entry.amount)}`}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
                        <button
                          type="button"
                          onClick={() => onSelectObra(obraId)}
                          className="text-blue-700 hover:underline truncate max-w-[65%]"
                        >
                          {obraCode} {obraName} ({ccCode})
                        </button>
                        <span>
                          {entry.type === 'custo_previsto'
                            ? 'Valor Previsto'
                            : entry.status}
                        </span>
                      </div>
                    </div>
                  )
                )}
              </div>
            </>
          )}
        </div>
      </section>
    </div>
  );
}


