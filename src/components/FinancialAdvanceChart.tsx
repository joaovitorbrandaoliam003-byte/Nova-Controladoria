import React, { useId, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Plus, TrendingDown, TrendingUp } from 'lucide-react';
import type { FinancialAdvancePoint, Obra } from '../types/construction';
import {
  computeFinancialAdvanceSeries,
  formatCompactCurrency,
  formatCurrency,
  formatPercent,
  formatSignedCurrency,
} from '../utils/finance';

interface FinancialAdvanceChartProps {
  obra: Obra;
  onAddPlanned?: () => void;
  onAddRealized?: () => void;
}

type AdvanceViewMode = 'combinado' | 'mensal' | 'percentual';

interface AdvanceTooltipProps {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: FinancialAdvancePoint }>;
  viewMode: AdvanceViewMode;
}

function FinancialAdvanceTooltip({ active, payload, viewMode }: AdvanceTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const pt = payload[0]?.payload;
  if (!pt) return null;

  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 shadow-md text-xs min-w-[260px]">
      <p className="font-mono text-[11px] font-semibold text-slate-900 border-b border-slate-100 pb-1.5 mb-2">
        {pt.label} ·{' '}
        {viewMode === 'mensal'
          ? 'Movimento Mensal'
          : viewMode === 'percentual'
          ? 'Avanço Financeiro (%)'
          : 'Mensal + Curva Acumulada'}
      </p>

      <div className="space-y-1 font-mono tabular-nums">
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-600 font-sans">Previsto no Mês</span>
          <span className="font-semibold text-blue-700">
            {formatCurrency(pt.previstoMensal)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-600 font-sans">Gasto Real no Mês</span>
          <span
            className={`font-semibold ${
              pt.isMonthOverrun ? 'text-rose-700' : 'text-emerald-700'
            }`}
          >
            {formatCurrency(pt.gastoRealMensal)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-500 font-sans">Saldo do Mês</span>
          <span
            className={`font-medium ${
              pt.desvioMensal >= 0 ? 'text-emerald-700' : 'text-rose-700'
            }`}
          >
            {formatSignedCurrency(pt.desvioMensal)}
          </span>
        </div>

        <div className="border-t border-slate-100 pt-1.5 mt-1.5 space-y-1">
          <div className="flex items-center justify-between gap-4">
            <span className="text-slate-600 font-sans">Previsto Acumulado</span>
            <span className="font-semibold text-blue-700">
              {formatCurrency(pt.previstoAcumulado)}{' '}
              <span className="text-[11px] font-normal text-slate-500">
                ({formatPercent(pt.avancoPrevistoPercent)})
              </span>
            </span>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span className="text-slate-600 font-sans">Gasto Real Acumulado</span>
            <span
              className={`font-semibold ${
                pt.isAccumulatedOverrun ? 'text-rose-700' : 'text-emerald-700'
              }`}
            >
              {formatCurrency(pt.gastoRealAcumulado)}{' '}
              <span className="text-[11px] font-normal text-slate-500">
                ({formatPercent(pt.avancoRealPercent)})
              </span>
            </span>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span className="text-slate-600 font-sans">Saldo (Prev. − Gasto)</span>
            <span
              className={`font-semibold ${
                pt.saldoAcumulado >= 0 ? 'text-emerald-700' : 'text-rose-700'
              }`}
            >
              {formatSignedCurrency(pt.saldoAcumulado)}
            </span>
          </div>
          <div className="flex items-center justify-between gap-4 text-[11px] text-slate-500 pt-0.5">
            <span className="font-sans">Gasto s/ Contrato</span>
            <span>{formatPercent(pt.consumoContratoPercent)}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

export function FinancialAdvanceChart({
  obra,
  onAddPlanned,
  onAddRealized,
}: FinancialAdvanceChartProps) {
  const [viewMode, setViewMode] = useState<AdvanceViewMode>('combinado');
  const [selectedCcId, setSelectedCcId] = useState<string>('todos');
  const rawUid = useId();
  const gradientPrefix = rawUid.replace(/[^a-zA-Z0-9_-]/g, '');

  const activeCcId = useMemo(() => {
    if (selectedCcId === 'todos') return null;
    return obra.costCenters.some((cc) => cc.id === selectedCcId) ? selectedCcId : null;
  }, [obra.costCenters, selectedCcId]);

  const series = useMemo(
    () => computeFinancialAdvanceSeries(obra, activeCcId),
    [obra, activeCcId]
  );

  const stats = useMemo(() => {
    const last = series[series.length - 1];
    if (!last) {
      return {
        previstoTotal: 0,
        gastoTotal: 0,
        saldoTotal: 0,
        avancoRealPercent: 0,
        consumoContratoPercent: 0,
        isOverBudget: false,
        hasAnyCostData: false,
      };
    }

    const hasAnyCostData = series.some(
      (pt) => pt.previstoMensal > 0 || pt.gastoRealMensal > 0
    );

    return {
      previstoTotal: last.previstoAcumulado,
      gastoTotal: last.gastoRealAcumulado,
      saldoTotal: last.saldoAcumulado,
      avancoRealPercent: last.avancoRealPercent,
      consumoContratoPercent: last.consumoContratoPercent,
      isOverBudget: last.isAccumulatedOverrun,
      hasAnyCostData,
    };
  }, [series]);

  const realizedColor = stats.isOverBudget ? '#e11d48' : '#059669';
  const areaGradId = `advance-real-${gradientPrefix}`;
  const pctGradId = `advance-pct-${gradientPrefix}`;

  const maxPercentDomain = useMemo(() => {
    let highest = 100;
    for (const pt of series) {
      highest = Math.max(highest, pt.avancoPrevistoPercent, pt.avancoRealPercent);
    }
    return Math.ceil(Math.max(105, highest * 1.08) / 10) * 10;
  }, [series]);

  return (
    <section
      data-testid="financial-advance-chart"
      aria-label="Gráfico da curva de avanço financeiro comparando previsto mensal versus gasto real"
      className="rounded-xl surface-card overflow-hidden"
    >
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 border-b border-slate-200 px-6 py-5">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Curva de Avanço Financeiro: Previsto Mensal vs. Gasto Real
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Comparativo mensal e avanço acumulado do Valor Previsto frente ao Valor Gasto real ao longo do cronograma da obra.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start lg:self-auto shrink-0">
          {obra.costCenters.length > 1 && (
            <select
              aria-label="Filtrar curva de avanço por centro de custo"
              value={activeCcId ?? 'todos'}
              onChange={(e) => setSelectedCcId(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-blue-700 focus:outline-none max-w-[220px]"
            >
              <option value="todos">Todos os Centros ({obra.costCenters.length})</option>
              {obra.costCenters.map((cc) => (
                <option key={cc.id} value={cc.id}>
                  {cc.code} — {cc.name}
                </option>
              ))}
            </select>
          )}

          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
            {(
              [
                { id: 'combinado', label: 'Curva + Mensal' },
                { id: 'mensal', label: 'Mensal (Barras)' },
                { id: 'percentual', label: 'Avanço (%)' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setViewMode(tab.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-all duration-200 ease-out whitespace-nowrap ${
                  viewMode === tab.id
                    ? 'bg-white text-slate-900 shadow-[0_1px_3px_rgba(15,23,42,0.08)]'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 border-b border-slate-100 bg-slate-50/70 px-6 py-4 text-xs">
        <div>
          <span className="text-slate-500">Valor Previsto Acumulado</span>
          <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-blue-700">
            {formatCurrency(stats.previstoTotal)}
          </p>
        </div>
        <div>
          <span className="text-slate-500">Valor Gasto Real Acumulado</span>
          <p
            className={`mt-0.5 font-mono text-sm font-semibold tabular-nums ${
              stats.isOverBudget ? 'text-rose-700' : 'text-slate-900'
            }`}
          >
            {formatCurrency(stats.gastoTotal)}
          </p>
        </div>
        <div>
          <span className="text-slate-500">Avanço Financeiro (Gasto / Prev.)</span>
          <p
            className={`mt-0.5 font-mono text-sm font-semibold tabular-nums ${
              stats.isOverBudget ? 'text-rose-700' : 'text-slate-900'
            }`}
          >
            {formatPercent(stats.avancoRealPercent)}
            {obra.contractValue > 0 && (
              <span className="font-sans text-xs font-normal text-slate-500">
                {' '}
                · {formatPercent(stats.consumoContratoPercent)} s/ contrato
              </span>
            )}
          </p>
        </div>
        <div>
          <span className="text-slate-500">Saldo (Previsto − Gasto)</span>
          <p
            className={`mt-0.5 font-mono text-sm font-semibold tabular-nums inline-flex items-center gap-1 ${
              stats.saldoTotal >= 0 ? 'text-emerald-700' : 'text-rose-700'
            }`}
          >
            {stats.saldoTotal >= 0 ? (
              <TrendingUp className="h-3.5 w-3.5 shrink-0" />
            ) : (
              <TrendingDown className="h-3.5 w-3.5 shrink-0" />
            )}
            {formatSignedCurrency(stats.saldoTotal)}
          </p>
        </div>
      </div>

      {/* Recharts Container */}
      <div key={viewMode} className="tab-panel-enter p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
            {viewMode === 'combinado' && (
              <>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-xs bg-blue-300" aria-hidden="true" />
                  Previsto no Mês
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-xs bg-emerald-500" aria-hidden="true" />
                  Gasto Real no Mês
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className="inline-block h-0.5 w-5 border-t-2 border-dashed border-blue-700"
                    aria-hidden="true"
                  />
                  Curva Previsto Acum.
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className={`inline-block h-0.5 w-5 ${
                      stats.isOverBudget ? 'bg-rose-600' : 'bg-emerald-600'
                    }`}
                    aria-hidden="true"
                  />
                  Curva Gasto Real Acum.
                </span>
              </>
            )}

            {viewMode === 'mensal' && (
              <>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-xs bg-blue-600" aria-hidden="true" />
                  Previsto Mensal
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-xs bg-emerald-600" aria-hidden="true" />
                  Gasto Real (Dentro do Previsto)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-xs bg-rose-600" aria-hidden="true" />
                  Gasto Real (Acima do Mês)
                </span>
              </>
            )}

            {viewMode === 'percentual' && (
              <>
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className="inline-block h-0.5 w-5 border-t-2 border-dashed border-blue-700"
                    aria-hidden="true"
                  />
                  Avanço Previsto (%)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className={`inline-block h-0.5 w-5 ${
                      stats.isOverBudget ? 'bg-rose-600' : 'bg-emerald-600'
                    }`}
                    aria-hidden="true"
                  />
                  Avanço Gasto Real (%)
                </span>
              </>
            )}
          </div>

          <span className="font-mono text-[11px] text-slate-500 tabular-nums">
            {series.length} {series.length === 1 ? 'mês' : 'meses'} no cronograma
          </span>
        </div>

        {!stats.hasAnyCostData ? (
          <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50/50 px-6 py-10 text-center">
            <p className="text-sm font-medium text-slate-800">
              Nenhum custo previsto ou gasto real lançado ainda neste período
            </p>
            <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto">
              Lance os valores previstos por mês e os gastos realizados para acompanhar a curva de avanço financeiro da obra.
            </p>
            {(onAddPlanned || onAddRealized) && (
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
                {onAddPlanned && (
                  <button
                    type="button"
                    onClick={onAddPlanned}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-white px-3.5 py-2 text-xs font-medium text-blue-700 hover:bg-blue-50 whitespace-nowrap"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Lançar Valor Previsto
                  </button>
                )}
                {onAddRealized && (
                  <button
                    type="button"
                    onClick={onAddRealized}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-800 whitespace-nowrap"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Lançar Valor Gasto
                  </button>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="h-[330px] w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              {viewMode === 'combinado' ? (
                <ComposedChart
                  data={series}
                  margin={{ top: 12, right: 16, left: 8, bottom: 8 }}
                  barGap={4}
                >
                  <defs>
                    <linearGradient id={areaGradId} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={realizedColor} stopOpacity={0.2} />
                      <stop offset="95%" stopColor={realizedColor} stopOpacity={0.01} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: '#475569', fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }}
                    axisLine={{ stroke: '#cbd5e1' }}
                    tickLine={false}
                    interval="preserveStartEnd"
                    minTickGap={24}
                  />
                  <YAxis
                    width={88}
                    tickFormatter={(val: number) => formatCompactCurrency(val)}
                    tick={{ fill: '#64748b', fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(241, 245, 249, 0.8)' }}
                    content={<FinancialAdvanceTooltip viewMode={viewMode} />}
                  />
                  <Bar
                    dataKey="previstoMensal"
                    name="Previsto no Mês"
                    fill="#93c5fd"
                    radius={[3, 3, 0, 0]}
                    maxBarSize={20}
                  />
                  <Bar
                    dataKey="gastoRealMensal"
                    name="Gasto Real no Mês"
                    radius={[3, 3, 0, 0]}
                    maxBarSize={20}
                  >
                    {series.map((entry) => (
                      <Cell
                        key={entry.monthKey}
                        fill={entry.isMonthOverrun ? '#fb7185' : '#34d399'}
                      />
                    ))}
                  </Bar>
                  <Area
                    type="monotone"
                    dataKey="gastoRealAcumulado"
                    name="Gasto Real Acumulado"
                    stroke={realizedColor}
                    strokeWidth={2.75}
                    fill={`url(#${areaGradId})`}
                    dot={series.length <= 16 ? { r: 3.25, fill: realizedColor, strokeWidth: 0 } : false}
                    activeDot={{ r: 5.5, fill: realizedColor, stroke: '#ffffff', strokeWidth: 2 }}
                  />
                  <Line
                    type="monotone"
                    dataKey="previstoAcumulado"
                    name="Previsto Acumulado"
                    stroke="#1d4ed8"
                    strokeWidth={2.25}
                    strokeDasharray="5 4"
                    dot={series.length <= 16 ? { r: 3, fill: '#1d4ed8', strokeWidth: 0 } : false}
                    activeDot={{ r: 5, fill: '#1d4ed8', stroke: '#ffffff', strokeWidth: 2 }}
                  />
                </ComposedChart>
              ) : viewMode === 'mensal' ? (
                <BarChart
                  data={series}
                  margin={{ top: 12, right: 16, left: 8, bottom: 8 }}
                  barGap={6}
                  barCategoryGap="24%"
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: '#475569', fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }}
                    axisLine={{ stroke: '#cbd5e1' }}
                    tickLine={false}
                    interval="preserveStartEnd"
                    minTickGap={24}
                  />
                  <YAxis
                    width={88}
                    tickFormatter={(val: number) => formatCompactCurrency(val)}
                    tick={{ fill: '#64748b', fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: '#f1f5f9' }}
                    content={<FinancialAdvanceTooltip viewMode={viewMode} />}
                  />
                  <Bar
                    dataKey="previstoMensal"
                    name="Previsto Mensal"
                    fill="#2563eb"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={28}
                  />
                  <Bar
                    dataKey="gastoRealMensal"
                    name="Gasto Real Mensal"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={28}
                  >
                    {series.map((entry) => (
                      <Cell
                        key={entry.monthKey}
                        fill={entry.isMonthOverrun ? '#e11d48' : '#059669'}
                      />
                    ))}
                  </Bar>
                </BarChart>
              ) : (
                <AreaChart
                  data={series}
                  margin={{ top: 12, right: 16, left: 8, bottom: 8 }}
                >
                  <defs>
                    <linearGradient id={pctGradId} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={realizedColor} stopOpacity={0.22} />
                      <stop offset="95%" stopColor={realizedColor} stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: '#475569', fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }}
                    axisLine={{ stroke: '#cbd5e1' }}
                    tickLine={false}
                    interval="preserveStartEnd"
                    minTickGap={24}
                  />
                  <YAxis
                    width={58}
                    domain={[0, maxPercentDomain]}
                    tickFormatter={(val: number) => `${val}%`}
                    tick={{ fill: '#64748b', fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    cursor={{ stroke: '#94a3b8', strokeDasharray: '3 3' }}
                    content={<FinancialAdvanceTooltip viewMode={viewMode} />}
                  />
                  <ReferenceLine
                    y={100}
                    stroke="#94a3b8"
                    strokeDasharray="4 4"
                    strokeWidth={1.25}
                  />
                  <Area
                    type="monotone"
                    dataKey="avancoRealPercent"
                    name="Avanço Gasto Real (%)"
                    stroke={realizedColor}
                    strokeWidth={2.75}
                    fill={`url(#${pctGradId})`}
                    dot={series.length <= 16 ? { r: 3.5, fill: realizedColor, strokeWidth: 0 } : false}
                    activeDot={{ r: 5.5, fill: realizedColor, stroke: '#ffffff', strokeWidth: 2 }}
                  />
                  <Line
                    type="monotone"
                    dataKey="avancoPrevistoPercent"
                    name="Avanço Previsto (%)"
                    stroke="#1d4ed8"
                    strokeWidth={2.25}
                    strokeDasharray="5 4"
                    dot={series.length <= 16 ? { r: 3, fill: '#1d4ed8', strokeWidth: 0 } : false}
                    activeDot={{ r: 5, fill: '#1d4ed8', stroke: '#ffffff', strokeWidth: 2 }}
                  />
                </AreaChart>
              )}
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </section>
  );
}
