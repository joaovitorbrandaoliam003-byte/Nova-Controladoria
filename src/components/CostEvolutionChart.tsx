import React, { useMemo, useState } from 'react';
import { TrendingDown, TrendingUp } from 'lucide-react';
import type { CostTimelinePoint, Obra } from '../types/construction';
import {
  computeObraCostTimeline,
  formatCompactCurrency,
  formatCurrency,
  formatPercent,
  formatSignedCurrency,
} from '../utils/finance';

interface CostEvolutionChartProps {
  obra?: Obra;
  timelineOverride?: CostTimelinePoint[];
  title?: string;
  subtitle?: string;
  className?: string;
}

type ChartMode = 'acumulado' | 'mensal';

export function CostEvolutionChart({
  obra,
  timelineOverride,
  title = 'Evolução do Custo: Valor Previsto vs. Valor Gasto',
  subtitle,
  className = '',
}: CostEvolutionChartProps) {
  const [mode, setMode] = useState<ChartMode>('acumulado');
  const [selectedCcId, setSelectedCcId] = useState<string>('todos');
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  // Reset cost center selection if switching to another obra where that CC ID doesn't exist
  const activeCcId = useMemo(() => {
    if (!obra || selectedCcId === 'todos') return null;
    return obra.costCenters.some((cc) => cc.id === selectedCcId) ? selectedCcId : null;
  }, [obra, selectedCcId]);

  const timeline = useMemo(() => {
    if (timelineOverride) return timelineOverride;
    if (!obra) return [];
    return computeObraCostTimeline(obra, activeCcId);
  }, [obra, activeCcId, timelineOverride]);

  const selectedCc = useMemo(
    () => (obra && activeCcId ? obra.costCenters.find((c) => c.id === activeCcId) ?? null : null),
    [obra, activeCcId]
  );

  const activeIdx =
    hoveredIdx !== null && hoveredIdx >= 0 && hoveredIdx < timeline.length
      ? hoveredIdx
      : timeline.length - 1;

  const activePoint: CostTimelinePoint | null = timeline[activeIdx] ?? null;

  // SVG coordinate system
  const width = 960;
  const height = 290;
  const padLeft = 114;
  const padRight = 24;
  const padTop = 20;
  const padBottom = 38;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const maxY = useMemo(() => {
    let m = 10000;
    for (const pt of timeline) {
      if (mode === 'acumulado') {
        m = Math.max(m, pt.previstoAcumulado, pt.realizadoAcumulado);
      } else {
        m = Math.max(m, pt.previstoPeriodo, pt.realizadoPeriodo);
      }
    }
    return m * 1.12;
  }, [timeline, mode]);

  const getX = (index: number) => {
    if (timeline.length <= 1) return padLeft + plotW / 2;
    return padLeft + (index / (timeline.length - 1)) * plotW;
  };

  const getY = (value: number) => {
    const ratio = maxY > 0 ? Math.max(0, value) / maxY : 0;
    return padTop + plotH - ratio * plotH;
  };

  const yTicks = useMemo(() => {
    const steps = 4;
    return Array.from({ length: steps + 1 }, (_, i) => {
      const value = (maxY / steps) * i;
      return { value, y: getY(value) };
    });
  }, [maxY]);

  const { previstoPath, realizadoPath, areaOverrunPath, points } = useMemo(() => {
    const pts = timeline.map((pt, idx) => {
      const prevVal = mode === 'acumulado' ? pt.previstoAcumulado : pt.previstoPeriodo;
      const realVal = mode === 'acumulado' ? pt.realizadoAcumulado : pt.realizadoPeriodo;
      return {
        idx,
        x: getX(idx),
        yPrev: getY(prevVal),
        yReal: getY(realVal),
        prevVal,
        realVal,
        pt,
      };
    });

    const pPath = pts
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.yPrev.toFixed(1)}`)
      .join(' ');

    const rPath = pts
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.yReal.toFixed(1)}`)
      .join(' ');

    // Subtle shaded polygon between Realizado and Orçado curves
    let area = '';
    if (pts.length >= 2) {
      const topEdge = pts
        .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.yReal.toFixed(1)}`)
        .join(' ');
      const bottomEdge = [...pts]
        .reverse()
        .map((p) => `L ${p.x.toFixed(1)} ${p.yPrev.toFixed(1)}`)
        .join(' ');
      area = `${topEdge} ${bottomEdge} Z`;
    }

    return {
      previstoPath: pPath,
      realizadoPath: rPath,
      areaOverrunPath: area,
      points: pts,
    };
  }, [timeline, mode, maxY]);

  if (timeline.length === 0) {
    return (
      <section
        data-testid="cost-evolution-chart"
        className={`rounded-xl surface-card overflow-hidden flex flex-col ${className}`}
      >
        <div className="border-b border-slate-200 px-6 py-4">
          <h2 className="text-base font-semibold text-slate-900">{title}</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {subtitle ??
              'Curva temporal comparando Valor Previsto versus Valor Gasto.'}
          </p>
        </div>
        <div className="flex-1 flex flex-col items-center justify-center px-6 py-12 text-center min-h-[260px]">
          <p className="text-sm font-medium text-slate-800">
            Nenhum período de orçamento ou custo registrado ainda
          </p>
          <p className="mt-1 text-xs text-slate-500 max-w-sm">
            Ao cadastrar obras e lançar valores previstos ou realizados, a evolução mensal e a Curva S serão exibidas aqui.
          </p>
        </div>
      </section>
    );
  }

  const activePrev = activePoint
    ? mode === 'acumulado'
      ? activePoint.previstoAcumulado
      : activePoint.previstoPeriodo
    : 0;
  const activeReal = activePoint
    ? mode === 'acumulado'
      ? activePoint.realizadoAcumulado
      : activePoint.realizadoPeriodo
    : 0;
  const activeDesvio = activePrev - activeReal;
  const activeDesvioPct = activePrev > 0 ? ((activeReal - activePrev) / activePrev) * 100 : 0;
  const isOverrun = activeDesvio < -0.005;

  const latestPoint = timeline[timeline.length - 1];
  const latestIsOverrun = latestPoint.desvioAcumulado < -0.005;

  const labelStep = timeline.length > 10 ? 2 : 1;

  return (
    <section
      data-testid="cost-evolution-chart"
      className={`rounded-xl surface-card overflow-hidden ${className}`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-200 px-6 py-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">{title}</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {subtitle ??
              (selectedCc
                ? `Acompanhamento de Valor Previsto e Valor Gasto de ${selectedCc.code} — ${selectedCc.name}.`
                : 'Curva temporal comparando Valor Previsto versus Valor Gasto.')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto">
          {obra && obra.costCenters.length > 1 && (
            <select
              aria-label="Filtrar gráfico por centro de custo"
              value={activeCcId ?? 'todos'}
              onChange={(e) => {
                setSelectedCcId(e.target.value);
                setHoveredIdx(null);
              }}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-blue-700 focus:outline-none max-w-[230px]"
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
            <button
              type="button"
              onClick={() => setMode('acumulado')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-all duration-200 ease-out whitespace-nowrap shrink-0 ${
                mode === 'acumulado'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Acumulado (Curva S)
            </button>
            <button
              type="button"
              onClick={() => setMode('mensal')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-all duration-200 ease-out whitespace-nowrap shrink-0 ${
                mode === 'mensal'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Mensal
            </button>
          </div>
        </div>
      </div>

      {/* Interactive Period Readout Strip */}
      {activePoint && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 border-b border-slate-100 bg-slate-50/70 px-6 py-4 text-xs">
          <div>
            <span className="text-slate-500">Período selecionado</span>
            <p className="mt-0.5 font-mono font-semibold text-slate-900 whitespace-nowrap">
              {activePoint.label}
              {hoveredIdx === null ? ' (atual)' : ''}
            </p>
          </div>
          <div>
            <span className="text-slate-500 inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-xs bg-blue-700 shrink-0" aria-hidden="true" />
              <span>{mode === 'mensal' ? 'Valor Previsto do Mês' : 'Valor Previsto'}</span>
            </span>
            <p className="mt-0.5 font-mono font-semibold tabular-nums text-blue-700 whitespace-nowrap">
              {formatCurrency(activePrev)}
            </p>
          </div>
          <div>
            <span className="text-slate-500 inline-flex items-center gap-1.5">
              <span
                className={`h-2 w-2 rounded-xs shrink-0 ${
                  latestIsOverrun ? 'bg-rose-600' : 'bg-emerald-600'
                }`}
                aria-hidden="true"
              />
              <span>{mode === 'mensal' ? 'Valor Gasto no Mês' : 'Valor Gasto Acumulado'}</span>
            </span>
            <p className="mt-0.5 font-mono font-semibold tabular-nums text-slate-900 whitespace-nowrap">
              {formatCurrency(activeReal)}
            </p>
          </div>
          <div>
            <span className="block text-slate-500">Saldo no período</span>
            <p
              className={`mt-0.5 font-mono font-semibold tabular-nums flex flex-wrap items-center gap-x-1.5 gap-y-0.5 ${
                isOverrun ? 'text-rose-700' : 'text-emerald-700'
              }`}
            >
              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                {isOverrun ? (
                  <TrendingDown className="h-3.5 w-3.5 shrink-0" />
                ) : (
                  <TrendingUp className="h-3.5 w-3.5 shrink-0" />
                )}
                <span>{formatSignedCurrency(activeDesvio)}</span>
              </span>
              <span className="text-[11px] font-normal text-slate-500 whitespace-nowrap">
                ({activeDesvioPct >= 0 ? '+' : ''}
                {formatPercent(activeDesvioPct)})
              </span>
            </p>
          </div>
        </div>
      )}

      {/* Line Chart SVG */}
      <div key={mode} className="tab-panel-enter px-5 sm:px-6 pt-5 pb-6">
        <div className="w-full overflow-x-auto">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="w-full h-auto min-w-[500px] select-none"
            role="img"
            aria-label={
              obra
                ? `Gráfico de linha de evolução de custo orçado versus realizado da obra ${obra.name}`
                : 'Gráfico consolidado de evolução do custo orçado versus realizado do portfólio'
            }
            onMouseLeave={() => setHoveredIdx(null)}
          >
            {/* Horizontal grid lines & Y axis labels */}
            {yTicks.map((tick, i) => (
              <g key={i}>
                <line
                  x1={padLeft}
                  y1={tick.y}
                  x2={width - padRight}
                  y2={tick.y}
                  stroke="#e2e8f0"
                  strokeWidth={1}
                  strokeDasharray={i === 0 ? undefined : '3 3'}
                />
                <text
                  x={padLeft - 10}
                  y={tick.y + 4}
                  textAnchor="end"
                  fill="#64748b"
                  fontSize="12.5"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {formatCompactCurrency(tick.value)}
                </text>
              </g>
            ))}

            {mode === 'acumulado' ? (
              <>
                {/* Variance Fill between curves */}
                {areaOverrunPath && (
                  <path
                    d={areaOverrunPath}
                    fill={
                      latestIsOverrun
                        ? 'rgba(220, 38, 38, 0.08)'
                        : 'rgba(22, 163, 74, 0.07)'
                    }
                  />
                )}

                {/* Vertical hover crosshair */}
                {points[activeIdx] && (
                  <line
                    x1={points[activeIdx].x}
                    y1={padTop}
                    x2={points[activeIdx].x}
                    y2={padTop + plotH}
                    stroke="#94a3b8"
                    strokeWidth={1}
                    strokeDasharray="3 3"
                  />
                )}

                {/* Orçado Line (Planned Budget) */}
                <path
                  d={previstoPath}
                  fill="none"
                  stroke="#1d4ed8"
                  strokeWidth={2.25}
                  strokeDasharray="6 4"
                />

                {/* Realizado Line (Actual Cost) */}
                <path
                  d={realizadoPath}
                  fill="none"
                  stroke={latestIsOverrun ? '#dc2626' : '#059669'}
                  strokeWidth={2.75}
                />

                {/* Data Points & X-axis labels */}
                {points.map((p) => {
                  const isActive = p.idx === activeIdx;
                  const colWidth =
                    timeline.length > 1 ? plotW / (timeline.length - 1) : plotW;
                  return (
                    <g key={p.pt.monthKey}>
                      {(p.idx % labelStep === 0 || p.idx === points.length - 1) && (
                        <text
                          x={p.x}
                          y={height - 12}
                          textAnchor="middle"
                          fill={isActive ? '#0f172a' : '#64748b'}
                          fontWeight={isActive ? 600 : 400}
                          fontSize="12.5"
                          fontFamily="JetBrains Mono, monospace"
                        >
                          {p.pt.label}
                        </text>
                      )}

                      <circle
                        cx={p.x}
                        cy={p.yPrev}
                        r={isActive ? 4.5 : 3}
                        fill="#ffffff"
                        stroke="#1d4ed8"
                        strokeWidth={2}
                      />

                      <circle
                        cx={p.x}
                        cy={p.yReal}
                        r={isActive ? 5 : 3.25}
                        fill={latestIsOverrun ? '#dc2626' : '#059669'}
                        stroke="#ffffff"
                        strokeWidth={1.75}
                      />

                      <rect
                        x={p.x - colWidth / 2}
                        y={padTop}
                        width={colWidth}
                        height={plotH + 24}
                        fill="transparent"
                        className="cursor-pointer"
                        onMouseEnter={() => setHoveredIdx(p.idx)}
                        onClick={() => setHoveredIdx(p.idx)}
                      />
                    </g>
                  );
                })}
              </>
            ) : (
              (() => {
                const slotW = plotW / Math.max(1, points.length);
                const barW = Math.min(20, Math.max(6, slotW * 0.28));
                const baselineY = padTop + plotH;
                return points.map((p) => {
                  const isActive = p.idx === activeIdx;
                  const centerX = padLeft + slotW * p.idx + slotW / 2;
                  const prevH = Math.max(0, baselineY - p.yPrev);
                  const realH = Math.max(0, baselineY - p.yReal);
                  const monthOverrun = p.realVal > p.prevVal + 0.01;
                  return (
                    <g key={p.pt.monthKey}>
                      {isActive && (
                        <rect
                          x={padLeft + slotW * p.idx + 2}
                          y={padTop}
                          width={Math.max(4, slotW - 4)}
                          height={plotH}
                          rx={4}
                          fill="#f1f5f9"
                        />
                      )}
                      <rect
                        x={centerX - barW - 2}
                        y={p.yPrev}
                        width={barW}
                        height={Math.max(prevH, p.prevVal > 0 ? 3 : 0)}
                        rx={3}
                        fill={isActive ? '#1d4ed8' : '#93c5fd'}
                      />
                      <rect
                        x={centerX + 2}
                        y={p.yReal}
                        width={barW}
                        height={Math.max(realH, p.realVal > 0 ? 3 : 0)}
                        rx={3}
                        fill={
                          monthOverrun
                            ? isActive
                              ? '#dc2626'
                              : '#f87171'
                            : isActive
                            ? '#059669'
                            : '#34d399'
                        }
                      />
                      {(p.idx % labelStep === 0 || p.idx === points.length - 1) && (
                        <text
                          x={centerX}
                          y={height - 12}
                          textAnchor="middle"
                          fill={isActive ? '#0f172a' : '#64748b'}
                          fontWeight={isActive ? 700 : 400}
                          fontSize="12.5"
                          fontFamily="JetBrains Mono, monospace"
                        >
                          {p.pt.label}
                        </text>
                      )}
                      <rect
                        x={padLeft + slotW * p.idx}
                        y={padTop}
                        width={slotW}
                        height={plotH + 24}
                        fill="transparent"
                        className="cursor-pointer"
                        onMouseEnter={() => setHoveredIdx(p.idx)}
                        onClick={() => setHoveredIdx(p.idx)}
                      />
                    </g>
                  );
                });
              })()
            )}
          </svg>
        </div>

        {/* Chart Footer Legend */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 text-xs text-slate-600">
          <div className="flex flex-wrap items-center gap-5">
            <span className="inline-flex items-center gap-2">
              <span
                className="inline-block w-5 border-t-2 border-dashed border-blue-700"
                aria-hidden="true"
              />
              Valor Previsto
            </span>
            <span className="inline-flex items-center gap-2">
              <span
                className={`inline-block w-5 border-t-2 ${
                  latestIsOverrun ? 'border-rose-600' : 'border-emerald-600'
                }`}
                aria-hidden="true"
              />
              Valor Gasto ({latestIsOverrun ? 'Acima do Previsto' : 'Dentro do Previsto'})
            </span>
          </div>
          <span className="text-slate-500">
            Passe o cursor ou clique nos meses para inspecionar o desvio pontual.
          </span>
        </div>
      </div>
    </section>
  );
}
