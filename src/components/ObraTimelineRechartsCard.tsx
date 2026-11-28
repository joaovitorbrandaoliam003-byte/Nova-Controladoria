import React, { useMemo, useState } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { TrendingDown, TrendingUp } from 'lucide-react';
import type { CostTimelinePoint, Obra } from '../types/construction';
import {
  computeObraCostTimeline,
  formatCompactCurrency,
  formatCurrency,
  formatPercent,
  formatSignedCurrency,
} from '../utils/finance';

interface ObraTimelineRechartsCardProps {
  obra: Obra;
}

type TimelineMode = 'acumulado' | 'mensal';

interface CustomTooltipProps {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: CostTimelinePoint }>;
  mode: TimelineMode;
}

function TimelineTooltip({ active, payload, mode }: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const pt = payload[0]?.payload;
  if (!pt) return null;

  const isAccumulated = mode === 'acumulado';
  const previstoVal = isAccumulated ? pt.previstoAcumulado : pt.previstoPeriodo;
  const realizadoVal = isAccumulated ? pt.realizadoAcumulado : pt.realizadoPeriodo;
  const desvioVal = previstoVal - realizadoVal;
  const isOver = realizadoVal > previstoVal + 0.005;

  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 shadow-md text-xs min-w-[240px]">
      <p className="font-mono text-[11px] font-semibold text-slate-900 border-b border-slate-100 pb-1.5 mb-2">
        {pt.label} · {isAccumulated ? 'Visão Acumulada' : 'Movimento do Mês'}
      </p>

      <div className="space-y-1 font-mono tabular-nums">
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-600 font-sans">Valor Previsto</span>
          <span className="font-semibold text-blue-700">{formatCurrency(previstoVal)}</span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-600 font-sans">Valor Gasto</span>
          <span className={`font-semibold ${isOver ? 'text-rose-700' : 'text-emerald-700'}`}>
            {formatCurrency(realizadoVal)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4 border-t border-slate-100 pt-1 mt-1">
          <span className="text-slate-600 font-sans">Saldo (Prev. − Gasto)</span>
          <span className={`font-semibold ${desvioVal >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
            {formatSignedCurrency(desvioVal)}
          </span>
        </div>
        {isAccumulated && (
          <div className="flex items-center justify-between gap-4 text-[11px] text-slate-500 pt-0.5">
            <span className="font-sans">Gasto só neste mês</span>
            <span>{formatCurrency(pt.realizadoPeriodo)}</span>
          </div>
        )}
      </div>
    </div>
  );
}

export function ObraTimelineRechartsCard({ obra }: ObraTimelineRechartsCardProps) {
  const [mode, setMode] = useState<TimelineMode>('acumulado');

  const timeline = useMemo(() => computeObraCostTimeline(obra), [obra]);

  const summaryStats = useMemo(() => {
    const last = timeline[timeline.length - 1];
    if (!last) {
      return {
        previstoTotal: 0,
        realizadoTotal: 0,
        desvioTotal: 0,
        execPercent: 0,
        isOverBudget: false,
      };
    }
    const previstoTotal = last.previstoAcumulado;
    const realizadoTotal = last.realizadoAcumulado;
    const desvioTotal = previstoTotal - realizadoTotal;
    const execPercent =
      previstoTotal > 0 ? (realizadoTotal / previstoTotal) * 100 : realizadoTotal > 0 ? 100 : 0;

    return {
      previstoTotal,
      realizadoTotal,
      desvioTotal,
      execPercent,
      isOverBudget: realizadoTotal > previstoTotal + 0.005,
    };
  }, [timeline]);

  const previstoKey = mode === 'acumulado' ? 'previstoAcumulado' : 'previstoPeriodo';
  const realizadoKey = mode === 'acumulado' ? 'realizadoAcumulado' : 'realizadoPeriodo';
  const realizedColor = summaryStats.isOverBudget ? '#e11d48' : '#059669';

  return (
    <section
      aria-label="Gráfico de evolução do orçamento previsto vs. realizado acumulado"
      className="rounded-xl surface-card overflow-hidden"
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-200 px-6 py-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Evolução Mensal: Valor Previsto vs. Valor Gasto
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {mode === 'acumulado'
              ? 'Curva S acumulada mês a mês comparando o Valor Previsto contra o Valor Gasto.'
              : 'Comparativo mês a mês entre o Valor Previsto do período e o Valor Gasto.'}
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 self-start sm:self-auto shrink-0">
          <button
            type="button"
            onClick={() => setMode('acumulado')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-all duration-200 ease-out whitespace-nowrap ${
              mode === 'acumulado'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Acumulado
          </button>
          <button
            type="button"
            onClick={() => setMode('mensal')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-all duration-200 ease-out whitespace-nowrap ${
              mode === 'mensal'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Mensal
          </button>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 border-b border-slate-100 bg-slate-50/70 px-6 py-4 text-xs">
        <div>
          <span className="text-slate-500">Valor Previsto (Obra)</span>
          <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-blue-700">
            {formatCurrency(summaryStats.previstoTotal)}
          </p>
        </div>
        <div>
          <span className="text-slate-500">Valor Gasto (Acum.)</span>
          <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-slate-900">
            {formatCurrency(summaryStats.realizadoTotal)}
          </p>
        </div>
        <div>
          <span className="text-slate-500">Saldo (Previsto − Gasto)</span>
          <p
            className={`mt-0.5 font-mono text-sm font-semibold tabular-nums inline-flex items-center gap-1 ${
              summaryStats.desvioTotal >= 0 ? 'text-emerald-700' : 'text-rose-700'
            }`}
          >
            {summaryStats.desvioTotal >= 0 ? (
              <TrendingUp className="h-3.5 w-3.5 shrink-0" />
            ) : (
              <TrendingDown className="h-3.5 w-3.5 shrink-0" />
            )}
            {formatSignedCurrency(summaryStats.desvioTotal)}
          </p>
        </div>
        <div>
          <span className="text-slate-500">Execução do orçamento</span>
          <p
            className={`mt-0.5 font-mono text-sm font-semibold tabular-nums ${
              summaryStats.isOverBudget ? 'text-rose-700' : 'text-slate-900'
            }`}
          >
            {formatPercent(summaryStats.execPercent)}
            <span className="font-sans text-xs font-normal text-slate-500">
              {' '}
              · {timeline.length} {timeline.length === 1 ? 'mês' : 'meses'}
            </span>
          </p>
        </div>
      </div>

      {/* Chart */}
      <div key={mode} className="tab-panel-enter p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
            <span className="inline-flex items-center gap-2">
              <span
                className="inline-block h-0.5 w-5 border-t-2 border-dashed border-blue-700"
                aria-hidden="true"
              />
              Valor Previsto ({mode === 'acumulado' ? 'Acumulado' : 'Mensal'})
            </span>
            <span className="inline-flex items-center gap-2">
              <span
                className={`inline-block h-0.5 w-5 ${
                  summaryStats.isOverBudget ? 'bg-rose-600' : 'bg-emerald-600'
                }`}
                aria-hidden="true"
              />
              Valor Gasto ({mode === 'acumulado' ? 'Acumulado' : 'Mensal'})
            </span>
          </div>
          {mode === 'acumulado' && summaryStats.previstoTotal > 0 && (
            <span className="font-mono text-[11px] tabular-nums text-slate-500">
              Valor Previsto: {formatCompactCurrency(summaryStats.previstoTotal)}
            </span>
          )}
        </div>

        {timeline.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-500">
            Defina as datas de início e término ou registre lançamentos para visualizar a curva mensal da obra.
          </div>
        ) : (
          <div className="h-[310px] w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={timeline}
                margin={{ top: 12, right: 16, left: 8, bottom: 8 }}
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
                  width={86}
                  tickFormatter={(val: number) => formatCompactCurrency(val)}
                  tick={{ fill: '#64748b', fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ stroke: '#94a3b8', strokeDasharray: '3 3' }}
                  content={<TimelineTooltip mode={mode} />}
                />
                {mode === 'acumulado' && summaryStats.previstoTotal > 0 && (
                  <ReferenceLine
                    y={summaryStats.previstoTotal}
                    stroke="#94a3b8"
                    strokeDasharray="4 4"
                    strokeWidth={1}
                  />
                )}
                <Line
                  type="monotone"
                  dataKey={previstoKey}
                  name="Valor Previsto"
                  stroke="#1d4ed8"
                  strokeWidth={2.25}
                  strokeDasharray="5 4"
                  dot={timeline.length <= 16 ? { r: 3, fill: '#1d4ed8', strokeWidth: 0 } : false}
                  activeDot={{ r: 5, fill: '#1d4ed8', stroke: '#ffffff', strokeWidth: 2 }}
                />
                <Line
                  type="monotone"
                  dataKey={realizadoKey}
                  name="Valor Gasto"
                  stroke={realizedColor}
                  strokeWidth={2.75}
                  dot={
                    timeline.length <= 16
                      ? { r: 3.5, fill: realizedColor, strokeWidth: 0 }
                      : false
                  }
                  activeDot={{ r: 5.5, fill: realizedColor, stroke: '#ffffff', strokeWidth: 2 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </section>
  );
}
