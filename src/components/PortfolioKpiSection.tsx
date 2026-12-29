import React from 'react';
import {
  ArrowRight,
  Minus,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import type { PortfolioKpiMetrics, TrendDirection } from '../utils/finance';
import {
  formatCompactCurrency,
  formatCurrency,
  formatPercent,
  formatSignedCurrency,
} from '../utils/finance';

interface PortfolioKpiSectionProps {
  metrics: PortfolioKpiMetrics;
  cashMode?:boolean;
  annual?:boolean;
  onViewReports: () => void;
  onViewLedger?: () => void;
}

function TrendIcon({
  direction,
  className = 'h-3.5 w-3.5 shrink-0',
}: {
  direction: TrendDirection;
  className?: string;
}) {
  if (direction === 'up') {
    return <TrendingUp className={className} aria-hidden="true" />;
  }
  if (direction === 'down') {
    return <TrendingDown className={className} aria-hidden="true" />;
  }
  return <Minus className={className} aria-hidden="true" />;
}

function formatSignedPp(value: number): string {
  const absFormatted = formatPercent(Math.abs(value)).replace('%', ' p.p.');
  if (value > 0.05) return `+${absFormatted}`;
  if (value < -0.05) return `-${absFormatted}`;
  return 'Em linha';
}

function formatSignedPercentDiff(value: number): string {
  const absFormatted = formatPercent(Math.abs(value));
  if (value > 0.05) return `+${absFormatted}`;
  if (value < -0.05) return `-${absFormatted}`;
  return 'No previsto';
}

export function PortfolioKpiSection({
  metrics,
  cashMode=false,
  annual=false,
  onViewReports,
  onViewLedger,
}: PortfolioKpiSectionProps) {
  const variable = !!metrics.hasVariableContracts;
  const onlyVariable = variable && metrics.variableCount === metrics.totalObras;
  const hasBudget=metrics.budgetedCount>0;
  const mixedBudget=hasBudget && metrics.semOrcamentoCount>0;
  const isExecOver = metrics.percentualExecucaoPrevisto > 100.05;
  const isExecWarn = !isExecOver && metrics.percentualExecucaoPrevisto >= 90;
  const result = cashMode ? metrics.caixaReal : metrics.resultadoRealizado;
  const margin = cashMode
    ? (metrics.receitaRecebida > 0 ? result / metrics.receitaRecebida * 100 : null)
    : metrics.margemRealizadaPercent;
  const isProfit = cashMode ? result > 0.005 : metrics.statusConsolidado === 'lucro';
  const isLoss = cashMode ? result < -0.005 : metrics.statusConsolidado === 'prejuizo';
  const hasPendencias = metrics.pendenciasFinanceirasTotal > 0.005;

  const recebidoShareInContract =
    metrics.receitaContratada > 0
      ? Math.min(100, (metrics.receitaRecebida / metrics.receitaContratada) * 100)
      : 0;
  const aReceberShareInContract =
    metrics.receitaContratada > 0
      ? Math.min(
          Math.max(0, 100 - recebidoShareInContract),
          (metrics.receitaAReceber / metrics.receitaContratada) * 100
        )
      : 0;

  return (
    <section
      aria-label="Painel de KPIs executivos do portfólio"
      data-testid="portfolio-kpi-section"
      className="space-y-4"
    >
      {/* Executive 4-Pillar KPI Matrix with Trend Indicators */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 2xl:gap-5">
        {/* 1. Margem de caixa (%) Consolidada */}
        <article
          data-testid="portfolio-kpi-margem-lucro"
          className={`min-w-0 rounded-2xl border border-t-4 p-6 surface-card-soft-shadow flex flex-col justify-between ${
            isProfit
              ? 'border-emerald-200 border-t-emerald-500 bg-gradient-to-br from-emerald-50/75 via-white to-white'
              : isLoss
              ? 'border-rose-200 border-t-rose-500 bg-gradient-to-br from-rose-50/75 via-white to-white'
              : 'border-slate-200 border-t-blue-600 bg-white'
          }`}
        >
          <div className="min-w-0">
            <div className="flex items-start justify-between gap-2 min-h-[32px]">
              <h2 className="text-xs font-semibold text-slate-700 leading-snug">
                {cashMode?'Margem de caixa sobre recebimentos':'Margem de caixa Consolidada'}
              </h2>
              {!cashMode && !variable && <span
                data-testid="kpi-trend-margem"
                className={`inline-flex items-center gap-1 font-mono text-[11px] font-semibold whitespace-nowrap shrink-0 ${
                  metrics.margemTrend === 'up'
                    ? 'text-emerald-700'
                    : metrics.margemTrend === 'down'
                    ? 'text-rose-700'
                    : 'text-slate-600'
                }`}
                title="Variação da margem realizada em relação à margem prevista (pontos percentuais)"
              >
                <TrendIcon direction={metrics.margemTrend} />
                {metrics.margemTrend === 'flat'
                  ? 'Em linha'
                  : `${formatSignedPp(metrics.margemVariacaoPp)}`}
              </span>}
            </div>

            <p
              className={`mt-2.5 text-2xl 2xl:text-3xl font-bold font-display tabular-nums tracking-tight break-words ${
                isProfit
                  ? 'text-emerald-700'
                  : isLoss
                  ? 'text-rose-700'
                  : 'text-slate-950'
              }`}
            >
              {margin === null ? '—' : formatPercent(margin)}
            </p>

            <p className="mt-1.5 text-xs text-slate-600 tabular-nums">
              {cashMode ? 'Resultado de caixa:' : 'Apuração:'}{' '}
              <strong className="font-mono text-slate-900 whitespace-nowrap">
                {formatSignedCurrency(result)}
              </strong>
            </p>
          </div>

          <div className="mt-4 border-t border-slate-200/80 pt-3 space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs tabular-nums">
              <span className="text-slate-600 truncate">
                Prev.:{' '}
                <strong className="font-mono text-slate-800">
                  {variable || !hasBudget || annual ? '—' : formatPercent(metrics.margemPrevistaPercent)}
                </strong>
              </span>
              <span className="font-mono text-[11px] text-slate-600 whitespace-nowrap shrink-0">
                {cashMode ? 'Recebimentos − desembolsos' : `${metrics.obrasEmLucro} lucro · ${metrics.obrasEmPrejuizo} prej.`}
              </span>
            </div>
            <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden" aria-hidden="true">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  isLoss ? 'bg-rose-600' : 'bg-emerald-600'
                }`}
                style={{
                  width: `${Math.max(0, Math.min(100, Math.abs(margin ?? 0)))}%`,
                }}
              />
            </div>
          </div>
        </article>

        {/* 2. Receita Total Contratada */}
        <article
          data-testid="portfolio-kpi-receita-contratada"
          className="min-w-0 rounded-2xl surface-card-executive border-t-4 border-t-blue-600 p-6 flex flex-col justify-between"
        >
          <div className="min-w-0">
            <div className="flex items-start justify-between gap-2 min-h-[32px]">
              <h2 className="text-xs font-semibold text-slate-600 leading-snug">
                {onlyVariable ? 'Faturamento bruto' : 'Contratos fixos (valor global)'}
              </h2>
              {!variable && !annual && <span
                data-testid="kpi-trend-receita"
                className={`inline-flex items-center gap-1 font-mono text-[11px] font-semibold whitespace-nowrap shrink-0 ${
                  metrics.receitaTrend === 'up' ? 'text-emerald-700' : 'text-slate-500'
                }`}
                title={cashMode ? "Percentual recebido sobre o valor do contrato" : "Percentual medido sobre o valor global contratado"}
              >
                <TrendIcon direction={metrics.receitaTrend} />
                {cashMode ? formatPercent(recebidoShareInContract) + ' do contrato recebido' : formatPercent(metrics.percentualMedido) + ' med.'}
              </span>}
            </div>

            <p className="mt-2.5 text-xl 2xl:text-2xl font-bold font-display tabular-nums tracking-tight text-slate-950 break-words">
              {formatCurrency(onlyVariable ? metrics.receitaMedida : metrics.receitaContratada)}
            </p>

            <p className="mt-1.5 text-xs text-slate-500 tabular-nums">
              {metrics.totalObras}{' '}
              {metrics.totalObras === 1 ? 'obra' : 'obras'}{variable && ' · Sem teto nas obras por medição'}{!cashMode && !variable && !annual && <> · A medir: <span className="font-mono font-medium text-slate-700">{formatCompactCurrency(metrics.receitaAMedir)}</span></>}
            </p>
            {variable && !onlyVariable && <p className="mt-1 text-xs text-slate-600">Medições (contratos variáveis): <strong className="text-slate-900">{formatCurrency(metrics.receitaMedidaVariavel)}</strong></p>}
          </div>

          <div className="mt-4 border-t border-slate-100 pt-3 space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs tabular-nums">
              <span className="text-slate-600 truncate">
                {cashMode?'Recebido:':'Medido:'}{' '}
                <strong className="font-mono text-slate-900">
                  {formatCompactCurrency(cashMode ? metrics.receitaRecebida : metrics.receitaMedida)}
                </strong>
              </span>
              <span className="font-mono font-semibold text-emerald-700 whitespace-nowrap shrink-0">
                {cashMode ? 'Em aberto: ' + formatCompactCurrency(metrics.receitaAReceber) : formatPercent(metrics.percentualRecebidoSobreMedido) + ' rec.'}
              </span>
            </div>
            {!variable && !annual && <div
              className="h-2 w-full rounded-full bg-slate-100 overflow-hidden flex"
              aria-hidden="true"
            >
              <div
                className="h-full bg-emerald-600 transition-all duration-300"
                style={{ width: `${recebidoShareInContract}%` }}
              />
              <div
                className="h-full bg-emerald-300 transition-all duration-300"
                style={{ width: `${aReceberShareInContract}%` }}
              />
            </div>}
          </div>
        </article>

        {/* 3. Custo Realizado Acumulado */}
        <article
          data-testid="portfolio-kpi-custo-realizado"
          className="min-w-0 rounded-2xl surface-card-executive border-t-4 border-t-blue-600 p-6 flex flex-col justify-between"
        >
          <div className="min-w-0">
            <div className="flex items-start justify-between gap-2 min-h-[32px]">
              <h2 className="text-xs font-semibold text-slate-600 leading-snug">
                {cashMode?'Pagamentos acumulados':'Custo Realizado Acumulado'}
              </h2>
              {hasBudget && <span
                data-testid="kpi-trend-custo"
                className={`inline-flex items-center gap-1 font-mono text-[11px] font-semibold whitespace-nowrap shrink-0 ${
                  metrics.custoTrend === 'up'
                    ? 'text-rose-700'
                    : metrics.custoTrend === 'down'
                    ? 'text-emerald-700'
                    : 'text-slate-600'
                }`}
                title="Variação do custo realizado acumulado em relação ao valor previsto"
              >
                <TrendIcon direction={metrics.custoTrend} />
                {metrics.custoTrend === 'flat'
                  ? 'No prev.'
                  : `${formatSignedPercentDiff(metrics.custoVariacaoPrevistoPercent)} prev.`}
              </span>}
            </div>

            <p className="mt-2.5 text-xl 2xl:text-2xl font-bold font-display tabular-nums tracking-tight text-slate-950 break-words">
              {formatCurrency(metrics.custoRealizado)}
            </p>

            <p className="mt-1.5 text-xs text-slate-500 tabular-nums">
              {hasBudget ? <>Previsto {mixedBudget ? '(obras orçadas)' : ''}: <span className="text-blue-700 font-medium">{formatCompactCurrency(metrics.custoPrevisto)}</span></> : 'Sem orçamento de custos cadastrado'}
            </p>
            {mixedBudget && <p className="mt-1 text-xs text-slate-600">Gastos sem orçamento: <strong>{formatCompactCurrency(metrics.custoSemOrcamento)}</strong></p>}
          </div>
          <div className="mt-4 border-t border-slate-100 pt-3 space-y-2">
            {hasBudget ? <>
              <div className="flex items-center justify-between gap-2 text-xs tabular-nums">
                <span className="text-slate-600">{mixedBudget ? 'Saldo das obras orçadas' : 'Saldo orçado'}</span>
                <span className={`font-mono font-semibold ${metrics.saldoOrcamentario >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>{formatSignedCurrency(metrics.saldoOrcamentario)}</span>
              </div>
              <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden" aria-hidden="true"><div className={`h-full rounded-full ${isExecOver?'bg-rose-600':isExecWarn?'bg-amber-600':'bg-blue-700'}`} style={{width:`${Math.min(100,metrics.percentualExecucaoPrevisto)}%`}} /></div>
            </> : <p className="text-xs text-slate-500">Desvio e execução orçamentária: não aplicáveis.</p>}
          </div>
        </article>

        {/* 4. Total de Pendências Financeiras */}
        <article
          data-testid="portfolio-kpi-pendencias"
          className="min-w-0 rounded-2xl surface-card-executive border-t-4 border-t-blue-600 p-6 flex flex-col justify-between"
        >
          <div className="min-w-0">
            <div className="flex items-start justify-between gap-2 min-h-[32px]">
              <h2 className="text-xs font-semibold text-slate-600 leading-snug">
                Total de Pendências Financeiras
              </h2>
              <span
                data-testid="kpi-trend-pendencias"
                className={`inline-flex items-center gap-1 font-mono text-[11px] font-semibold whitespace-nowrap shrink-0 ${
                  !hasPendencias
                    ? 'text-emerald-700'
                    : metrics.pendenciasTrend === 'up'
                    ? 'text-emerald-700'
                    : metrics.pendenciasTrend === 'down'
                    ? 'text-rose-700'
                    : 'text-amber-700'
                }`}
                title="Exposição de pendências financeiras sobre o contrato e direção do saldo líquido pendente"
              >
                <TrendIcon direction={metrics.pendenciasTrend} />
                {!hasPendencias
                  ? 'Em dia'
                  : variable ? 'Pendências' : `${formatPercent(metrics.pendenciasSobreContratoPercent)} contr.`}
              </span>
            </div>

            <p
              className={`mt-2.5 text-[18px] sm:text-[19px] 2xl:text-[22px] font-bold font-mono tabular-nums tracking-tight whitespace-nowrap ${
                hasPendencias ? 'text-amber-700' : 'text-emerald-700'
              }`}
            >
              {formatCurrency(metrics.pendenciasFinanceirasTotal)}
            </p>

            <p className="mt-1.5 text-xs text-slate-500 tabular-nums">
              {metrics.pendenciasCount}{' '}
              {metrics.pendenciasCount === 1 ? 'item' : 'itens'} · Líq.:{' '}
              <span
                className={`font-mono font-medium whitespace-nowrap ${
                  metrics.saldoLiquidoPendencias >= 0 ? 'text-emerald-700' : 'text-rose-700'
                }`}
              >
                {formatSignedCurrency(metrics.saldoLiquidoPendencias)}
              </span>
            </p>
          </div>

          <div className="mt-4 border-t border-slate-100 pt-3 space-y-1.5 text-xs tabular-nums">
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-600 truncate">
                A pagar ({metrics.pendenciasAPagarCount})
              </span>
              <span
                className={`font-mono font-semibold whitespace-nowrap shrink-0 ${
                  metrics.custoAPagar > 0 ? 'text-amber-700' : 'text-slate-700'
                }`}
              >
                {formatCurrency(metrics.custoAPagar)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-600 truncate">
                A receber ({metrics.pendenciasAReceberCount})
              </span>
              <span className="font-mono font-semibold text-emerald-700 whitespace-nowrap shrink-0">
                {formatCurrency(metrics.receitaAReceber)}
              </span>
            </div>
          </div>
        </article>
      </div>

      {/* Unified Executive Composition & Operational Cashflow Strip */}
      <div className="rounded-xl surface-card overflow-hidden">
        {/* Contract Capital Allocation Bar */}
        {!annual && !variable && hasBudget && !mixedBudget && <div className="px-5 py-4 border-b border-slate-200/80 space-y-2.5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <span className="text-xs font-semibold text-slate-800">
              Composição do Valor Global do Contrato
            </span>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-slate-600 tabular-nums">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-slate-900 shrink-0" aria-hidden="true" />
                Gasto:{' '}
                <strong className="font-mono text-slate-900">
                  {formatCompactCurrency(metrics.custoRealizado)}
                </strong>{' '}
                <span className="font-mono text-slate-500">
                  ({formatPercent(metrics.percentualConsumoContrato)})
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-blue-600 shrink-0" aria-hidden="true" />
                Saldo a Gastar (Prev.):{' '}
                <strong className="font-mono text-blue-700">
                  {formatCompactCurrency(metrics.composition.previstoRestante)}
                </strong>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-emerald-500 shrink-0" aria-hidden="true" />
                Margem Livre:{' '}
                <strong className="font-mono text-emerald-700">
                  {formatCompactCurrency(metrics.composition.margemLivre)}
                </strong>
              </span>
              {metrics.composition.excessoSobreContrato > 0 && (
                <span className="inline-flex items-center gap-1.5 text-rose-700">
                  <span className="h-2.5 w-2.5 rounded-xs bg-rose-600 shrink-0" aria-hidden="true" />
                  Excedente:{' '}
                  <strong className="font-mono">
                    {formatCompactCurrency(metrics.composition.excessoSobreContrato)}
                  </strong>
                </span>
              )}
            </div>
          </div>

          <div
            className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden flex"
            role="img"
            aria-label={`Composição do contrato: ${formatPercent(metrics.composition.gastoPercent)} gasto, ${formatPercent(metrics.composition.previstoRestantePercent)} saldo previsto e ${formatPercent(metrics.composition.margemLivrePercent)} margem livre`}
          >
            {metrics.composition.gastoPercent > 0 && (
              <div
                className="h-full bg-slate-900 transition-all duration-300"
                style={{ width: `${metrics.composition.gastoPercent}%` }}
              />
            )}
            {metrics.composition.previstoRestantePercent > 0 && (
              <div
                className="h-full bg-blue-600 transition-all duration-300"
                style={{ width: `${metrics.composition.previstoRestantePercent}%` }}
              />
            )}
            {metrics.composition.margemLivrePercent > 0 && (
              <div
                className="h-full bg-emerald-500 transition-all duration-300"
                style={{ width: `${metrics.composition.margemLivrePercent}%` }}
              />
            )}
            {metrics.composition.excessoPercent > 0 && (
              <div
                className="h-full bg-rose-600 transition-all duration-300"
                style={{ width: `${metrics.composition.excessoPercent}%` }}
              />
            )}
          </div>
        </div>}

        {/* 4-Column Operational Cashflow & Health Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200/70">
          <div className="px-5 py-3.5 min-w-0">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-slate-500">{hasBudget ? "Valor Previsto"+(mixedBudget?" (obras orçadas)":"") : "Orçamento de custos"}</span>
              <span className="font-mono font-medium text-blue-700 tabular-nums whitespace-nowrap shrink-0">
                {variable || !hasBudget || annual ? '' : formatPercent(metrics.percentualPrevistoSobreContrato) + ' contr.'}
              </span>
            </div>
            <div className="mt-1 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
              <p className="font-mono text-sm font-bold tabular-nums text-blue-700 whitespace-nowrap">
                {hasBudget ? formatCurrency(metrics.custoPrevisto) : 'Não aplicável'}
              </p>
              <span className="font-mono text-xs tabular-nums text-slate-500 whitespace-nowrap">
                {hasBudget ? 'Exec.: '+formatPercent(metrics.percentualExecucaoPrevisto) : 'Sem orçamento cadastrado'}
              </span>
            </div>
          </div>

          <div className="px-5 py-3.5 min-w-0">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-slate-500">Receita Recebida</span>
              <span className="font-mono font-medium text-emerald-700 tabular-nums whitespace-nowrap shrink-0">
                {cashMode ? (variable ? '—' : formatPercent(recebidoShareInContract) + ' do contrato') : formatPercent(metrics.percentualRecebidoSobreMedido) + ' medido'}
              </span>
            </div>
            <div className="mt-1 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
              <p className="font-mono text-sm font-bold tabular-nums text-emerald-700 whitespace-nowrap">
                {formatCurrency(metrics.receitaRecebida)}
              </p>
              <span className="font-mono text-xs tabular-nums text-slate-500 whitespace-nowrap">
                Quitado: {formatCompactCurrency(metrics.custoPago)}
              </span>
            </div>
          </div>

          <div className="px-5 py-3.5 min-w-0">
            <p className="text-xs text-slate-500">Resultado de caixa</p>
            <div className="mt-1 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
              <p
                className={`font-mono text-sm font-bold tabular-nums whitespace-nowrap ${
                  metrics.caixaReal >= 0 ? 'text-emerald-700' : 'text-rose-700'
                }`}
              >
                {formatSignedCurrency(metrics.caixaReal)}
              </p>
              <span className="font-mono text-xs tabular-nums text-slate-500 whitespace-nowrap">
                Recebido − pago: {formatSignedCurrency(metrics.caixaReal)}
              </span>
            </div>
          </div>

          <div className="px-5 py-3.5 min-w-0">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-slate-500">Saúde & Movimentações</span>
              <div className="flex items-center gap-2.5 shrink-0">
                {onViewLedger && (
                  <button
                    type="button"
                    onClick={onViewLedger}
                    className="inline-flex items-center gap-0.5 text-xs font-medium text-slate-700 hover:text-slate-950 hover:underline whitespace-nowrap shrink-0"
                  >
                    Pendências
                  </button>
                )}
                <button
                  type="button"
                  onClick={onViewReports}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline whitespace-nowrap shrink-0"
                >
                  Relatórios
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
            <p className="mt-1 font-mono text-xs font-semibold tabular-nums text-slate-800 whitespace-nowrap">
              {metrics.noOrcamentoCount} ok · {metrics.atencaoCount} atenção ·{' '}
              <span className={metrics.estouradosCount > 0 ? 'text-rose-700' : ''}>
                {metrics.estouradosCount} estour.
              </span>
              {metrics.semOrcamentoCount>0 && <span className="block text-slate-500">{metrics.semOrcamentoCount} sem orçamento</span>}
            </p>
            <p className="text-[11px] font-mono text-slate-500 tabular-nums">
              {metrics.lancamentosCount} itens · {metrics.credoresCount} credores
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

