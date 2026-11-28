import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { TrendingDown, TrendingUp } from 'lucide-react';
import type { Obra, ObraSummary } from '../types/construction';
import {
  formatCompactCurrency,
  formatCurrency,
  formatPercent,
  formatSignedCurrency,
} from '../utils/finance';

interface ObraWithSummary {
  obra: Obra;
  summary: ObraSummary;
}

interface ObraBudgetRechartsCardProps {
  obrasWithSummaries: ObraWithSummary[];
  onSelectObra: (obraId: string) => void;
  onNewObra?: () => void;
}

interface ObraChartPoint {
  obraId: string;
  code: string;
  name: string;
  shortName: string;
  client: string;
  orcamento: number;
  gastos: number;
  contrato: number;
  medido: number;
  desvio: number;
  percentualExec: number;
  resultado: number;
  isOverBudget: boolean;
  isWarning: boolean;
}

type ComparisonMode = 'orcamento_gastos' | 'receita_custos' | 'completo';

interface CustomTooltipProps {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: ObraChartPoint }>;
}

function BudgetComparisonTooltip({ active, payload }: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const pt = payload[0]?.payload;
  if (!pt) return null;

  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 shadow-md text-xs max-w-xs">
      <p className="font-mono text-[11px] font-semibold text-slate-500">{pt.code}</p>
      <p className="font-semibold text-slate-900 truncate">{pt.name}</p>
      <p className="text-[11px] text-slate-500 truncate mb-2">{pt.client}</p>

      <div className="space-y-1 border-t border-slate-100 pt-2 font-mono tabular-nums">
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-600 font-sans">Valor Global do Contrato</span>
          <span className="text-slate-700">{formatCurrency(pt.contrato)}</span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-600 font-sans">Receita medida</span>
          <span className="font-semibold text-emerald-700">{formatCurrency(pt.medido)}</span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-600 font-sans">Valor Previsto</span>
          <span className="font-semibold text-blue-700">{formatCurrency(pt.orcamento)}</span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-600 font-sans">Valor Gasto</span>
          <span
            className={`font-semibold ${
              pt.isOverBudget ? 'text-rose-700' : 'text-slate-900'
            }`}
          >
            {formatCurrency(pt.gastos)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4 border-t border-slate-100 pt-1 mt-1">
          <span className="text-slate-600 font-sans">Saldo (Previsto − Gasto)</span>
          <span
            className={`font-semibold ${
              pt.desvio >= 0 ? 'text-emerald-700' : 'text-rose-700'
            }`}
          >
            {formatSignedCurrency(pt.desvio)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-600 font-sans">Execução</span>
          <span className="font-semibold text-slate-900">
            {formatPercent(pt.percentualExec)}
          </span>
        </div>
      </div>
    </div>
  );
}

function ExecutionPercentTooltip({ active, payload }: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const pt = payload[0]?.payload;
  if (!pt) return null;

  const statusLabel = pt.isOverBudget
    ? 'Acima do orçamento'
    : pt.isWarning
    ? 'Em atenção (≥ 90%)'
    : 'Dentro do orçamento';

  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 shadow-md text-xs max-w-xs">
      <p className="font-mono text-[11px] font-semibold text-slate-500">{pt.code}</p>
      <p className="font-semibold text-slate-900 truncate mb-1.5">{pt.name}</p>
      <div className="space-y-1 border-t border-slate-100 pt-1.5 font-mono tabular-nums">
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-600 font-sans">Consumido</span>
          <span
            className={`font-semibold ${
              pt.isOverBudget
                ? 'text-rose-700'
                : pt.isWarning
                ? 'text-amber-700'
                : 'text-emerald-700'
            }`}
          >
            {formatPercent(pt.percentualExec)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-600 font-sans">Gasto / Previsto</span>
          <span className="text-slate-800">
            {formatCompactCurrency(pt.gastos)} / {formatCompactCurrency(pt.orcamento)}
          </span>
        </div>
        <p
          className={`pt-1 font-sans font-medium ${
            pt.isOverBudget
              ? 'text-rose-700'
              : pt.isWarning
              ? 'text-amber-700'
              : 'text-emerald-700'
          }`}
        >
          {statusLabel}
        </p>
      </div>
    </div>
  );
}

export function ObraBudgetRechartsCard({
  obrasWithSummaries,
  onSelectObra,
  onNewObra,
}: ObraBudgetRechartsCardProps) {
  const [chartMode, setChartMode] = useState<ComparisonMode>('completo');

  const chartData = useMemo<ObraChartPoint[]>(() => {
    return obrasWithSummaries.map(({ obra, summary }) => {
      const orcamento = Math.round(summary.totalPrevisto * 100) / 100;
      const gastos = Math.round(summary.totalRealizado * 100) / 100;
      const percentualExec =
        Math.round(summary.percentualOrcamentoConsumido * 10) / 10;
      const isOverBudget = gastos > orcamento + 0.005;
      const isWarning = !isOverBudget && percentualExec >= 90;
      const shortName =
        obra.name.length > 20 ? `${obra.name.slice(0, 18)}…` : obra.name;

      return {
        obraId: obra.id,
        code: obra.code,
        name: obra.name,
        shortName,
        client: obra.client,
        orcamento,
        gastos,
        contrato: Math.round(summary.receitaContratada * 100) / 100,
        medido: Math.round(summary.receitaMedida * 100) / 100,
        desvio: Math.round(summary.desvioOrcamentario * 100) / 100,
        percentualExec,
        resultado: Math.round(summary.resultadoRealizado * 100) / 100,
        isOverBudget,
        isWarning,
      };
    });
  }, [obrasWithSummaries]);

  const totals = useMemo(() => {
    const orcamentoTotal = chartData.reduce((acc, item) => acc + item.orcamento, 0);
    const gastosTotal = chartData.reduce((acc, item) => acc + item.gastos, 0);
    const contratoTotal = chartData.reduce((acc, item) => acc + item.contrato, 0);
    const receitaMedidaTotal = chartData.reduce((acc, item) => acc + item.medido, 0);
    const saldoTotal = orcamentoTotal - gastosTotal;
    const execTotal =
      orcamentoTotal > 0 ? (gastosTotal / orcamentoTotal) * 100 : gastosTotal > 0 ? 100 : 0;
    const estouradas = chartData.filter((item) => item.isOverBudget).length;
    return {
      orcamentoTotal,
      gastosTotal,
      contratoTotal,
      receitaMedidaTotal,
      saldoTotal,
      execTotal,
      estouradas,
    };
  }, [chartData]);

  const executionChartHeight = Math.max(260, Math.min(420, chartData.length * 48 + 56));
  const maxExecDomain = useMemo(() => {
    const highest = chartData.reduce((max, pt) => Math.max(max, pt.percentualExec), 100);
    return Math.ceil(Math.max(115, highest * 1.1) / 10) * 10;
  }, [chartData]);

  const handleBarClick = (_data: unknown, index: number) => {
    const target = chartData[index];
    if (target) {
      onSelectObra(target.obraId);
    }
  };

  return (
    <section
      aria-label="Gráficos de custos, orçamento e receita por obra"
      className="rounded-xl surface-card overflow-hidden"
    >
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 border-b border-slate-200 px-6 py-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Valor Global do Contrato, Valor Previsto e Valor Gasto por Obra
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Compare Valor Global do Contrato, Valor Previsto e Valor Gasto entre todas as obras. Clique em uma barra para abrir a obra.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setChartMode('completo')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-all duration-200 ease-out whitespace-nowrap ${
                chartMode === 'completo'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Contrato, Previsto & Gasto
            </button>
            <button
              type="button"
              onClick={() => setChartMode('orcamento_gastos')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-all duration-200 ease-out whitespace-nowrap ${
                chartMode === 'orcamento_gastos'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Previsto vs. Gasto
            </button>
            <button
              type="button"
              onClick={() => setChartMode('receita_custos')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-all duration-200 ease-out whitespace-nowrap ${
                chartMode === 'receita_custos'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Contrato/Medido vs. Gasto
            </button>
          </div>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 border-b border-slate-100 bg-slate-50/70 px-6 py-4 text-xs">
        <div>
          <span className="text-slate-500">Valor Global do Contrato</span>
          <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-emerald-700">
            {formatCurrency(totals.contratoTotal)}
          </p>
          <span className="block font-mono text-[11px] text-slate-600">
            Medido: {formatCompactCurrency(totals.receitaMedidaTotal)}
          </span>
        </div>
        <div>
          <span className="text-slate-500">Valor Previsto</span>
          <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-blue-700">
            {formatCurrency(totals.orcamentoTotal)}
          </p>
        </div>
        <div>
          <span className="text-slate-500">Valor Gasto</span>
          <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-slate-900">
            {formatCurrency(totals.gastosTotal)}
          </p>
          <span
            className={`block font-mono text-[11px] ${
              totals.saldoTotal >= 0 ? 'text-slate-600' : 'text-rose-700'
            }`}
          >
            Saldo (Prev. − Gasto): {formatSignedCurrency(totals.saldoTotal)}
          </span>
        </div>
        <div>
          <span className="text-slate-500">Execução média · Situação</span>
          <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-slate-900">
            {formatPercent(totals.execTotal)}
            <span className="font-sans text-xs font-normal text-slate-500">
              {' '}
              ·{' '}
              {totals.estouradas > 0
                ? `${totals.estouradas} ${totals.estouradas === 1 ? 'obra estourada' : 'obras estouradas'}`
                : 'Todas no orçamento'}
            </span>
          </p>
        </div>
      </div>

      {/* Recharts Grid */}
      {chartData.length === 0 ? (
        <div className="px-6 py-12 text-center">
          <p className="text-sm font-medium text-slate-800">
            Nenhuma obra cadastrada para comparação nos gráficos
          </p>
          <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto">
            Cadastre uma obra para comparar receita contratada/medida, orçamento previsto e custo realizado lado a lado.
          </p>
          {onNewObra && (
            <button
              type="button"
              onClick={onNewObra}
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800 transition-colors whitespace-nowrap"
            >
              + Cadastrar Primeira Obra
            </button>
          )}
        </div>
      ) : (
        <div
          key={chartMode}
          className="tab-panel-enter grid grid-cols-1 xl:grid-cols-12 divide-y xl:divide-y-0 xl:divide-x divide-slate-100"
        >
        {/* Primary Chart: Grouped BarChart */}
        <div className="xl:col-span-7 p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                {chartMode === 'receita_custos'
                  ? 'Receita Contratada/Medida vs. Custo Realizado'
                  : 'Valores por Empreendimento (R$)'}
              </h3>
              <p className="text-xs text-slate-500">
                {chartMode === 'receita_custos'
                  ? 'Comparação direta de faturamento e custos em cada obra.'
                  : 'Comparação entre receita, orçamento previsto e gastos realizados.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600">
              {(chartMode === 'completo' || chartMode === 'receita_custos') && (
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-xs bg-emerald-600" aria-hidden="true" />
                  {chartMode === 'receita_custos' ? 'Receita Medida' : 'Valor Global do Contrato'}
                </span>
              )}
              {(chartMode === 'completo' || chartMode === 'orcamento_gastos') && (
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-xs bg-blue-700" aria-hidden="true" />
                  Valor Previsto
                </span>
              )}
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-slate-800" aria-hidden="true" />
                Valor Gasto
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-rose-600" aria-hidden="true" />
                Estourado
              </span>
            </div>
          </div>

          <div className="h-[300px] w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={chartData}
                margin={{ top: 10, right: 12, left: 8, bottom: 8 }}
                barGap={5}
                barCategoryGap="22%"
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis
                  dataKey="code"
                  tick={{ fill: '#475569', fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }}
                  axisLine={{ stroke: '#cbd5e1' }}
                  tickLine={false}
                />
                <YAxis
                  width={84}
                  tickFormatter={(val: number) => formatCompactCurrency(val)}
                  tick={{ fill: '#64748b', fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: '#f1f5f9' }}
                  content={<BudgetComparisonTooltip />}
                />
                {chartMode === 'receita_custos' && (
                  <Bar
                    dataKey="contrato"
                    name="Valor Global do Contrato"
                    fill="#cbd5e1"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={28}
                    onClick={handleBarClick}
                    className="cursor-pointer"
                  />
                )}
                {(chartMode === 'completo' || chartMode === 'receita_custos') && (
                  <Bar
                    dataKey={chartMode === 'receita_custos' ? 'medido' : 'contrato'}
                    name={chartMode === 'receita_custos' ? 'Receita Medida' : 'Valor Global do Contrato'}
                    fill="#059669"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={28}
                    onClick={handleBarClick}
                    className="cursor-pointer"
                  />
                )}
                {(chartMode === 'completo' || chartMode === 'orcamento_gastos') && (
                  <Bar
                    dataKey="orcamento"
                    name="Valor Previsto"
                    fill="#1d4ed8"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={28}
                    onClick={handleBarClick}
                    className="cursor-pointer"
                  />
                )}
                <Bar
                  dataKey="gastos"
                  name="Valor Gasto"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={28}
                  onClick={handleBarClick}
                  className="cursor-pointer"
                >
                  {chartData.map((entry) => (
                    <Cell
                      key={entry.obraId}
                      fill={entry.isOverBudget ? '#e11d48' : '#1e293b'}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Companion Chart: Horizontal % Executed vs 100% ReferenceLine */}
        <div className="xl:col-span-5 p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Consumo do Orçamento (%)
              </h3>
              <p className="text-xs text-slate-500">
                Percentual gasto em relação ao previsto (limite de 100% do previsto).
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-emerald-600" aria-hidden="true" />
                &lt; 90%
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-amber-600" aria-hidden="true" />
                90–100%
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-rose-600" aria-hidden="true" />
                &gt; 100%
              </span>
            </div>
          </div>

          <div className="w-full min-w-0" style={{ height: `${executionChartHeight}px` }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={chartData}
                layout="vertical"
                margin={{ top: 8, right: 24, left: 4, bottom: 8 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                <XAxis
                  type="number"
                  domain={[0, maxExecDomain]}
                  tickFormatter={(val: number) => `${val}%`}
                  tick={{ fill: '#64748b', fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }}
                  axisLine={{ stroke: '#cbd5e1' }}
                  tickLine={false}
                />
                <YAxis
                  type="category"
                  dataKey="shortName"
                  width={128}
                  tick={{ fill: '#334155', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: '#f1f5f9' }}
                  content={<ExecutionPercentTooltip />}
                />
                <ReferenceLine
                  x={100}
                  stroke="#dc2626"
                  strokeDasharray="4 4"
                  strokeWidth={1.5}
                />
                <Bar
                  dataKey="percentualExec"
                  name="Execução (%)"
                  radius={[0, 4, 4, 0]}
                  barSize={20}
                  onClick={handleBarClick}
                  className="cursor-pointer"
                >
                  {chartData.map((entry) => (
                    <Cell
                      key={entry.obraId}
                      fill={
                        entry.isOverBudget
                          ? '#e11d48'
                          : entry.isWarning
                          ? '#d97706'
                          : '#059669'
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
        </div>
      )}
    </section>
  );
}
