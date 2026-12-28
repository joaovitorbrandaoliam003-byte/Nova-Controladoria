import React, { useMemo, useState } from 'react';
import { BarChart3, PieChart, SlidersHorizontal, Table as TableIcon, TrendingDown, TrendingUp } from 'lucide-react';
import {
  COST_CATEGORY_GROUPS,
  getCategoryGroupLabel,
  type CategoryCostSummary,
  type MonthlyBillingPoint,
} from '../types/construction';
import {
  formatCompactCurrency,
  formatCurrency,
  formatPercent,
  formatSignedCurrency,
} from '../utils/finance';

interface MonthlyBillingChartProps {
  series: MonthlyBillingPoint[];
  cashMode?:boolean;
  managerialMode?: boolean;
  onAddMeasurement?: () => void;
}

type BillingChartView = 'mensal' | 'acumulado' | 'tabela';

export function MonthlyBillingChart({
  series,
  cashMode=false,
  managerialMode=false,
  onAddMeasurement,
}: MonthlyBillingChartProps) {
  const [view, setView] = useState<BillingChartView>('mensal');
  const [collapsed, setCollapsed] = useState(false);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const visibleSeries = useMemo(() => {
    const active = series.filter(
      (m) => m.faturamentoMedido !== 0 || m.custoRealizado !== 0 || m.custoPrevisto > 0 || (cashMode && m.faturamentoPendente > 0)
    );
    return active.length > 0 ? active : series.slice(0, 6);
  }, [series, cashMode]);

  const totals = useMemo(
    () =>
      series.reduce(
        (acc, m) => ({
          faturamentoMedido: acc.faturamentoMedido + m.faturamentoMedido,
          faturamentoPago: acc.faturamentoPago + m.faturamentoPago,
          faturamentoPendente: acc.faturamentoPendente + m.faturamentoPendente,
          custoRealizado: acc.custoRealizado + m.custoRealizado,
          saldoMes: acc.saldoMes + m.saldoMes,
        }),
        {
          faturamentoMedido: 0,
          faturamentoPago: 0,
          faturamentoPendente: 0,
          custoRealizado: 0,
          saldoMes: 0,
        }
      ),
    [series]
  );

  const cumulativeSeries = useMemo(() => {
    let fatAcc = 0;
    let costAcc = 0;
    return visibleSeries.map((pt) => {
      fatAcc += pt.faturamentoMedido;
      costAcc += pt.custoRealizado;
      return {
        ...pt,
        fatAcc: Math.round(fatAcc * 100) / 100,
        costAcc: Math.round(costAcc * 100) / 100,
        saldoAcc: Math.round((fatAcc - costAcc) * 100) / 100,
      };
    });
  }, [visibleSeries]);

  const activeIdx =
    hoveredIdx !== null && hoveredIdx >= 0 && hoveredIdx < cumulativeSeries.length
      ? hoveredIdx
      : cumulativeSeries.length - 1;

  const activePoint = cumulativeSeries[activeIdx] ?? null;

  // SVG dimensions aligned with CostEvolutionChart for consistent full-width stacking
  const width = 960;
  const height = 290;
  const padLeft = 104;
  const padRight = 24;
  const padTop = 20;
  const padBottom = 36;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const maxY = useMemo(() => {
    let m = 10000;
    for (const pt of cumulativeSeries) {
      if (view === 'acumulado') {
        m = Math.max(m, pt.fatAcc, pt.costAcc);
      } else {
        m = Math.max(m, pt.faturamentoMedido, pt.custoRealizado);
      }
    }
    return m * 1.15;
  }, [cumulativeSeries, view]);

  const getY = (val: number) => {
    const ratio = maxY > 0 ? Math.max(0, val) / maxY : 0;
    return padTop + plotH - ratio * plotH;
  };

  const yTicks = useMemo(() => {
    const steps = 4;
    return Array.from({ length: steps + 1 }, (_, i) => {
      const value = (maxY / steps) * i;
      return { value, y: getY(value) };
    });
  }, [maxY]);

  if (visibleSeries.length === 0) {
    return (
      <section
        data-testid="monthly-billing-chart"
        aria-label="Faturamento mensal das medições"
        className="rounded-xl surface-card overflow-hidden flex flex-col flex-1"
      >
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              {cashMode ? 'Receita recebida vs. custo mensal' : 'Gráfico de Receita vs. Custo Mensal'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {managerialMode ? 'Recebimentos líquidos e custos pagos por baixa, mais provisões não quitadas por competência. Valores a receber não entram no resultado.' : cashMode ? 'Recebimentos e custos por data de baixa. Valores a receber não entram no resultado.' : 'Receita medida (paga e a receber) comparada aos custos realizados por mês.'}
            </p>
          </div>
          {onAddMeasurement && (
            <button
              type="button"
              onClick={onAddMeasurement}
              className="text-xs font-medium text-blue-700 hover:underline whitespace-nowrap shrink-0"
            >
              + Lançar Medição
            </button>
          )}
        </div>
        <div className="flex-1 flex flex-col items-center justify-center px-6 py-12 text-center min-h-[260px]">
          <p className="text-sm font-medium text-slate-800">
            Nenhuma medição de receita ou gasto mensal registrada
          </p>
          <p className="mt-1 text-xs text-slate-500 max-w-sm">
            Registre medições de receita e gastos para visualizar o comparativo mensal de receitas vs. custos.
          </p>
        </div>
      </section>
    );
  }

  const slotW = plotW / Math.max(1, cumulativeSeries.length);
  const barW = Math.min(24, Math.max(8, slotW * 0.28));
  const labelStep = cumulativeSeries.length > 10 ? 2 : 1;

  const fatLinePath = cumulativeSeries
    .map((pt, i) => {
      const x = padLeft + slotW * i + slotW / 2;
      const y = getY(pt.fatAcc);
      return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(' ');

  const costLinePath = cumulativeSeries
    .map((pt, i) => {
      const x = padLeft + slotW * i + slotW / 2;
      const y = getY(pt.costAcc);
      return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <section
      data-testid="monthly-billing-chart"
      aria-label="Faturamento mensal das medições"
      className="rounded-xl surface-card overflow-hidden flex flex-col"
    >
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-200 px-6 py-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            {cashMode ? 'Receita recebida vs. custo mensal' : 'Gráfico de Receita vs. Custo Mensal'}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {managerialMode ? 'Recebimentos líquidos e custos pagos por baixa, mais provisões não quitadas por competência. Valores a receber não entram no resultado.' : cashMode ? 'Recebimentos e custos por data de baixa. Valores a receber não entram no resultado.' : 'Receita medida (paga e a receber) comparada aos custos realizados por mês.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button type="button" aria-expanded={!collapsed} onClick={() => setCollapsed(v => !v)} className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-blue-800 whitespace-nowrap">{collapsed ? 'Expandir tabela' : 'Recolher tabela'}</button>
          {onAddMeasurement && (
            <button
              type="button"
              onClick={onAddMeasurement}
              className="text-xs font-medium text-blue-700 hover:underline whitespace-nowrap mr-1"
            >
              + Medição
            </button>
          )}

          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setView('mensal')}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium transition-all duration-200 ease-out whitespace-nowrap ${
                view === 'mensal'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <BarChart3 className="h-3 w-3" />
              Barras
            </button>
            <button
              type="button"
              onClick={() => setView('acumulado')}
              className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-all duration-200 ease-out whitespace-nowrap ${
                view === 'acumulado'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Acumulado
            </button>
            <button
              type="button"
              onClick={() => setView('tabela')}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium transition-all duration-200 ease-out whitespace-nowrap ${
                view === 'tabela'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <TableIcon className="h-3 w-3" />
              Tabela
            </button>
          </div>
        </div>
      </div>

      {!collapsed && <>
      {/* Interactive Readout Strip */}
      {activePoint && view !== 'tabela' && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 border-b border-slate-100 bg-slate-50/70 px-6 py-4 text-xs">
          <div>
            <span className="text-slate-500">Mês inspecionado</span>
            <p className="mt-0.5 font-mono font-semibold text-slate-900 whitespace-nowrap">
              {activePoint.label}
            </p>
          </div>
          <div>
            <span className="text-slate-500 inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-xs bg-emerald-600 shrink-0" aria-hidden="true" />
              <span>{view === 'acumulado' ? (cashMode ? 'Recebido Acum.' : 'Faturado Acum.') : cashMode?'Recebimentos do mês':'Medições do Mês'}</span>
            </span>
            <p className="mt-0.5 font-mono font-semibold tabular-nums text-emerald-700 whitespace-nowrap">
              {formatCurrency(
                view === 'acumulado' ? activePoint.fatAcc : activePoint.faturamentoMedido
              )}
            </p>
          </div>
          <div>
            <span className="text-slate-500 inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-xs bg-blue-700 shrink-0" aria-hidden="true" />
              <span>{view === 'acumulado' ? (managerialMode ? 'Custo Gerencial Acum.' : 'Valor Gasto Acum.') : managerialMode ? 'Custo Gerencial' : 'Valor Gasto'}</span>
            </span>
            <p className="mt-0.5 font-mono font-semibold tabular-nums text-slate-900 whitespace-nowrap">
              {formatCurrency(
                view === 'acumulado' ? activePoint.costAcc : activePoint.custoRealizado
              )}
            </p>
          </div>
          <div>
            <span className="text-slate-500">
              {view === 'acumulado' ? 'Saldo Acumulado' : 'Saldo do Mês'}
            </span>
            {(() => {
              const saldo =
                view === 'acumulado' ? activePoint.saldoAcc : activePoint.saldoMes;
              return (
                <p
                  className={`mt-0.5 font-mono font-semibold tabular-nums inline-flex items-center gap-1 whitespace-nowrap ${
                    saldo >= 0 ? 'text-emerald-700' : 'text-rose-700'
                  }`}
                >
                  {saldo >= 0 ? (
                    <TrendingUp className="h-3.5 w-3.5 shrink-0" />
                  ) : (
                    <TrendingDown className="h-3.5 w-3.5 shrink-0" />
                  )}
                  {formatSignedCurrency(saldo)}
                </p>
              );
            })()}
          </div>
        </div>
      )}

      {view === 'tabela' ? (
        <div key="tabela" className="tab-panel-enter overflow-x-auto flex-1">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-2.5 pl-6 pr-3">Mês</th>
                <th className="py-2.5 px-3 text-right">{cashMode ? 'Valor recebido' : 'Faturamento'}</th>
                <th className="py-2.5 px-3 text-right">{cashMode ? 'A receber' : 'Pago / Pend.'}</th>
                <th className="py-2.5 px-3 text-right">{managerialMode ? 'Custo gerencial' : 'Valor Gasto'}</th>
                <th className="py-2.5 pl-3 pr-6 text-right">{cashMode ? 'Resultado do mês' : 'Saldo Mês'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {visibleSeries.map((row) => (
                <tr key={row.monthKey} className="hover:bg-slate-50/70">
                  <td className="py-2.5 pl-6 pr-3 font-mono font-medium text-slate-800 whitespace-nowrap">
                    {row.label}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-emerald-700 whitespace-nowrap">
                    {formatCurrency(row.faturamentoMedido)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                    {cashMode ? (
                      <span className={row.faturamentoPendente > 0 ? 'text-amber-700' : 'text-slate-500'}>{formatCurrency(row.faturamentoPendente)}</span>
                    ) : (
                      <>
                        <span className="text-slate-700">{formatCompactCurrency(row.faturamentoPago)}</span>
                        {row.faturamentoPendente > 0 && (
                          <span className="block text-[11px] text-amber-700">
                            Pend: {formatCompactCurrency(row.faturamentoPendente)}
                          </span>
                        )}
                      </>
                    )}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-800 whitespace-nowrap">
                    {formatCurrency(row.custoRealizado)}
                  </td>
                  <td
                    className={`py-2.5 pl-3 pr-6 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                      row.saldoMes >= 0 ? 'text-emerald-700' : 'text-rose-700'
                    }`}
                  >
                    {formatSignedCurrency(row.saldoMes)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-900">
                <td className="py-2.5 pl-6 pr-3 font-mono">Total</td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-700 whitespace-nowrap">
                  {formatCurrency(totals.faturamentoMedido)}
                </td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                  {cashMode ? formatCurrency(totals.faturamentoPendente) : formatCompactCurrency(totals.faturamentoPago)}
                </td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                  {formatCurrency(totals.custoRealizado)}
                </td>
                <td
                  className={`py-2.5 pl-3 pr-6 text-right font-mono tabular-nums whitespace-nowrap ${
                    totals.saldoMes >= 0 ? 'text-emerald-700' : 'text-rose-700'
                  }`}
                >
                  {formatSignedCurrency(totals.saldoMes)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      ) : (
        <div key={view} className="tab-panel-enter px-5 sm:px-6 pt-5 pb-6 flex-1 flex flex-col justify-between">
          <div className="w-full overflow-x-auto">
            <svg
              viewBox={`0 0 ${width} ${height}`}
              className="w-full h-auto min-w-[500px] select-none"
              role="img"
              aria-label="Gráfico interativo de faturamento mensal das medições versus custos realizados"
              onMouseLeave={() => setHoveredIdx(null)}
            >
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

              {view === 'mensal' ? (
                cumulativeSeries.map((pt, idx) => {
                  const centerX = padLeft + slotW * idx + slotW / 2;
                  const isActive = idx === activeIdx;
                  const yRev = getY(pt.faturamentoMedido);
                  const yCost = getY(pt.custoRealizado);
                  const hRev = Math.max(0, padTop + plotH - yRev);
                  const hCost = Math.max(0, padTop + plotH - yCost);
                  const baseLineY = padTop + plotH;

                  return (
                    <g key={pt.monthKey}>
                      {isActive && (
                        <rect
                          x={padLeft + slotW * idx + 2}
                          y={padTop}
                          width={Math.max(4, slotW - 4)}
                          height={plotH}
                          rx={4}
                          fill="#f1f5f9"
                        />
                      )}
                      <rect
                        x={centerX - barW - 2}
                        y={yRev}
                        width={barW}
                        height={Math.max(hRev, pt.faturamentoMedido > 0 ? 3 : 0)}
                        rx={3}
                        fill={isActive ? '#059669' : '#10b981'}
                      />
                      <rect
                        x={centerX + 2}
                        y={yCost}
                        width={barW}
                        height={Math.max(hCost, pt.custoRealizado > 0 ? 3 : 0)}
                        rx={3}
                        fill={isActive ? '#1e40af' : '#3b82f6'}
                      />
                      {(idx % labelStep === 0 || idx === cumulativeSeries.length - 1) && (
                        <text
                          x={centerX}
                          y={baseLineY + 20}
                          textAnchor="middle"
                          fill={isActive ? '#0f172a' : '#64748b'}
                          fontWeight={isActive ? 700 : 400}
                          fontSize="12.5"
                          fontFamily="JetBrains Mono, monospace"
                        >
                          {pt.label}
                        </text>
                      )}
                      <rect
                        x={padLeft + slotW * idx}
                        y={padTop}
                        width={slotW}
                        height={plotH + 26}
                        fill="transparent"
                        className="cursor-pointer"
                        onMouseEnter={() => setHoveredIdx(idx)}
                        onClick={() => setHoveredIdx(idx)}
                      />
                    </g>
                  );
                })
              ) : (
                <>
                  <path d={fatLinePath} fill="none" stroke="#059669" strokeWidth={2.75} />
                  <path d={costLinePath} fill="none" stroke="#1d4ed8" strokeWidth={2.5} strokeDasharray="5 3" />
                  {cumulativeSeries.map((pt, idx) => {
                    const centerX = padLeft + slotW * idx + slotW / 2;
                    const isActive = idx === activeIdx;
                    const yRev = getY(pt.fatAcc);
                    const yCost = getY(pt.costAcc);
                    return (
                      <g key={pt.monthKey}>
                        {isActive && (
                          <line
                            x1={centerX}
                            y1={padTop}
                            x2={centerX}
                            y2={padTop + plotH}
                            stroke="#94a3b8"
                            strokeDasharray="3 3"
                          />
                        )}
                        <circle
                          cx={centerX}
                          cy={yRev}
                          r={isActive ? 5 : 3.25}
                          fill="#059669"
                          stroke="#ffffff"
                          strokeWidth={1.75}
                        />
                        <circle
                          cx={centerX}
                          cy={yCost}
                          r={isActive ? 4.5 : 3}
                          fill="#ffffff"
                          stroke="#1d4ed8"
                          strokeWidth={2}
                        />
                        {(idx % labelStep === 0 || idx === cumulativeSeries.length - 1) && (
                          <text
                            x={centerX}
                            y={padTop + plotH + 20}
                            textAnchor="middle"
                            fill={isActive ? '#0f172a' : '#64748b'}
                            fontWeight={isActive ? 700 : 400}
                            fontSize="12.5"
                            fontFamily="JetBrains Mono, monospace"
                          >
                            {pt.label}
                          </text>
                        )}
                        <rect
                          x={padLeft + slotW * idx}
                          y={padTop}
                          width={slotW}
                          height={plotH + 26}
                          fill="transparent"
                          className="cursor-pointer"
                          onMouseEnter={() => setHoveredIdx(idx)}
                          onClick={() => setHoveredIdx(idx)}
                        />
                      </g>
                    );
                  })}
                </>
              )}
            </svg>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-600">
            <div className="flex flex-wrap items-center gap-4">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-emerald-600" aria-hidden="true" />
                {cashMode?'Recebimentos':'Faturamento (Medições)'}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-blue-600" aria-hidden="true" />
                {managerialMode ? 'Custos gerenciais (pagamentos e provisões)' : 'Custos Realizados (Valor Gasto)'}
              </span>
            </div>
            <span className="font-mono text-[11px] text-slate-500 tabular-nums">
              Recebido: <strong className="text-emerald-700">{formatCompactCurrency(totals.faturamentoPago)}</strong>
              {totals.faturamentoPendente > 0 && (
                <> · A receber: <strong className="text-amber-700">{formatCompactCurrency(totals.faturamentoPendente)}</strong></>
              )}
            </span>
          </div>
        </div>
      )}
      </>}
    </section>
  );
}

interface CategoryBreakdownChartProps {
  actualOnly?: boolean;
  items: CategoryCostSummary[];
  customCategories?: string[];
  totalGlobalBudget?: number;
  onQuickAction?: () => void;
  onOpenSettings?: () => void;
  actionLabel?: string;
}

const DONUT_PALETTE = [
  '#1d4ed8', // Blue
  '#0891b2', // Cyan
  '#4f46e5', // Indigo
  '#059669', // Emerald
  '#d97706', // Amber
  '#e11d48', // Rose
  '#7c3aed', // Violet
  '#0d9488', // Teal
  '#ea580c', // Orange
  '#2563eb', // Royal Blue
  '#65a30d', // Lime
  '#db2777', // Pink
  '#0284c7', // Sky
  '#9333ea', // Purple
  '#ca8a04', // Yellow
  '#64748b', // Slate
];

export function CategoryBreakdownChart({
  items: sourceItems,
  actualOnly=false,
  customCategories = [],
  totalGlobalBudget,
  onQuickAction,
  onOpenSettings,
  actionLabel = '+ Lançar Custo',
}: CategoryBreakdownChartProps) {
  const items=useMemo(()=>actualOnly?sourceItems.map(item=>({...item,previsto:0,desvio:0,percentualExecutado:0})):sourceItems,[sourceItems,actualOnly]);
  const [view, setView] = useState<'grafico' | 'tabela'>('grafico');
  const [collapsed, setCollapsed] = useState(false);
  const [groupFilter, setGroupFilter] = useState<string>('todas');
  const [activeCategory, setActiveCategory] = useState<string | null>(null);

  const availableGroups = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of items) {
      const grp = getCategoryGroupLabel(item.category, customCategories);
      counts.set(grp, (counts.get(grp) ?? 0) + 1);
    }
    const ordered: Array<{ label: string; count: number }> = [];
    for (const grp of COST_CATEGORY_GROUPS) {
      const c = counts.get(grp.label) ?? 0;
      if (c > 0) ordered.push({ label: grp.label, count: c });
    }
    const customCount = counts.get('Naturezas Personalizadas') ?? 0;
    if (customCount > 0) {
      ordered.push({ label: 'Naturezas Personalizadas', count: customCount });
    }
    return ordered;
  }, [items, customCategories]);

  const filteredItems = useMemo(() => {
    if (groupFilter === 'todas') return items;
    return items.filter(
      (i) => getCategoryGroupLabel(i.category, customCategories) === groupFilter
    );
  }, [items, groupFilter, customCategories]);

  const totalRealizado = useMemo(
    () => filteredItems.reduce((acc, i) => acc + i.realizado, 0),
    [filteredItems]
  );

  const totalPrevisto = useMemo(
    () => filteredItems.reduce((acc, i) => acc + i.previsto, 0),
    [filteredItems]
  );

  const maxCategoryVal = useMemo(() => {
    let m = 10000;
    for (const i of filteredItems) {
      m = Math.max(m, i.previsto, i.realizado);
    }
    return m * 1.08;
  }, [filteredItems]);

  const selectedItem = useMemo(() => {
    if (activeCategory) {
      return (
        filteredItems.find((i) => i.category === activeCategory) ??
        filteredItems[0] ??
        null
      );
    }
    return filteredItems[0] ?? null;
  }, [filteredItems, activeCategory]);

  const hasCategoryBudgets = totalPrevisto > 0;

  const selectedSharePct = useMemo(() => {
    if (!selectedItem || totalRealizado <= 0) return 0;
    return Math.round((selectedItem.realizado / totalRealizado) * 1000) / 10;
  }, [selectedItem, totalRealizado]);

  // Donut segments computed cleanly from realized share (fallback to planned if zero realized)
  const donutSegments = useMemo(() => {
    const usePlanned = totalRealizado <= 0;
    const baseTotal = usePlanned ? totalPrevisto : totalRealizado;
    if (baseTotal <= 0) return [];
    const radius = 52;
    const circumference = 2 * Math.PI * radius;
    let offset = 0;

    return filteredItems
      .map((item, idx) => {
        const value = usePlanned ? item.previsto : item.realizado;
        const share = value / baseTotal;
        const length = share * circumference;
        const seg = {
          category: item.category,
          value,
          sharePercent: Math.round(share * 1000) / 10,
          dashArray: `${Math.max(0, length - 2)} ${circumference}`,
          dashOffset: -offset,
          color: DONUT_PALETTE[idx % DONUT_PALETTE.length],
        };
        offset += length;
        return seg;
      })
      .filter((s) => s.value > 0);
  }, [filteredItems, totalRealizado, totalPrevisto]);

  return (
    <section
      data-testid="category-breakdown-chart"
      aria-label="Composição de custos por natureza"
      className="rounded-xl surface-card overflow-hidden flex flex-col"
    >
      <div className="flex flex-col gap-3 border-b border-slate-200 px-6 py-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              {actualOnly ? 'Custos realizados por natureza' : 'Custos por Natureza: Valor Previsto vs. Valor Gasto'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {items.length} {items.length === 1 ? 'natureza ativa' : 'naturezas ativas'} · mão de obra, máquinas, materiais, etapas e personalizadas.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
            <button type="button" aria-expanded={!collapsed} onClick={() => setCollapsed(v => !v)} className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-blue-800 whitespace-nowrap">{collapsed ? 'Expandir tabela' : 'Recolher tabela'}</button>
            {onOpenSettings && (
              <button
                type="button"
                onClick={onOpenSettings}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:border-blue-700 hover:text-blue-700 transition-colors whitespace-nowrap"
              >
                <SlidersHorizontal className="h-3 w-3" />
                Personalizar
              </button>
            )}
            {onQuickAction && (
              <button
                type="button"
                onClick={onQuickAction}
                className="text-xs font-medium text-blue-700 hover:underline whitespace-nowrap mr-1"
              >
                {actionLabel}
              </button>
            )}
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setView('grafico')}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium transition-all duration-200 ease-out whitespace-nowrap ${
                  view === 'grafico'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <PieChart className="h-3 w-3" />
                Gráfico
              </button>
              <button
                type="button"
                onClick={() => setView('tabela')}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium transition-all duration-200 ease-out whitespace-nowrap ${
                  view === 'tabela'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <TableIcon className="h-3 w-3" />
                Tabela
              </button>
            </div>
          </div>
        </div>

        {!collapsed && availableGroups.length > 1 && (
          <div className="flex flex-wrap items-center gap-2">
            <label
              htmlFor="category-breakdown-group-filter"
              className="text-[11px] font-medium text-slate-500 whitespace-nowrap"
            >
              Grupo de Natureza:
            </label>
            <select
              id="category-breakdown-group-filter"
              value={groupFilter}
              onChange={(e) => {
                setGroupFilter(e.target.value);
                setActiveCategory(null);
              }}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 focus:border-blue-700 focus:outline-none"
            >
              <option value="todas">Todos os Grupos ({items.length})</option>
              {availableGroups.map((grp) => (
                <option key={grp.label} value={grp.label}>
                  {grp.label} ({grp.count})
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {!collapsed && <>
      {/* Selected Category Interactive Readout */}
      {selectedItem && view === 'grafico' && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 border-b border-slate-100 bg-slate-50/70 px-6 py-4 text-xs">
          <div>
            <span className="text-slate-500">Natureza selecionada</span>
            <p className="mt-0.5 font-semibold text-slate-900 truncate">
              {selectedItem.category}
            </p>
            <span className="block text-[11px] text-slate-500 truncate">
              {getCategoryGroupLabel(selectedItem.category, customCategories)}
            </span>
          </div>
          <div>
            <span className="text-slate-500">
              {actualOnly ? 'Base' : selectedItem.previsto > 0 ? 'Valor Previsto na Natureza' : 'Valor Previsto Total'}
            </span>
            <p className="mt-0.5 font-mono font-semibold tabular-nums text-blue-700 whitespace-nowrap">
              {actualOnly ? 'Gasto realizado' : selectedItem.previsto > 0 ? formatCurrency(selectedItem.previsto) : totalGlobalBudget ? formatCurrency(totalGlobalBudget) : '—'}
            </p>
          </div>
          <div>
            <span className="text-slate-500">Valor Gasto</span>
            <p className="mt-0.5 font-mono font-semibold tabular-nums text-slate-900 whitespace-nowrap">
              {formatCurrency(selectedItem.realizado)}
            </p>
          </div>
          <div>
            {selectedItem.previsto > 0 ? (
              <>
                <span className="text-slate-500">Saldo / Execução</span>
                <p
                  className={`mt-0.5 font-mono font-semibold tabular-nums whitespace-nowrap ${
                    selectedItem.desvio < -0.01 ? 'text-rose-700' : 'text-emerald-700'
                  }`}
                >
                  {formatSignedCurrency(selectedItem.desvio)}{' '}
                  <span className="text-[11px] font-normal text-slate-500">
                    ({formatPercent(selectedItem.percentualExecutado)})
                  </span>
                </p>
              </>
            ) : (
              <>
                <span className="text-slate-500">Participação nos Custos</span>
                <p className="mt-0.5 font-mono font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                  {formatPercent(selectedSharePct)}
                </p>
              </>
            )}
          </div>
        </div>
      )}

      {view === 'tabela' ? (
        <div key="tabela" className="tab-panel-enter overflow-x-auto flex-1">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-2.5 pl-6 pr-3">Natureza / Grupo</th>
                {hasCategoryBudgets && (
                  <th className="py-2.5 px-3 text-right">Valor Previsto</th>
                )}
                <th className="py-2.5 px-3 text-right">Valor Gasto</th>
                {hasCategoryBudgets && <th className="py-2.5 px-3 text-right">Saldo (Prev. − Gasto)</th>}
                <th className="py-2.5 pl-3 pr-6 text-right">
                  {hasCategoryBudgets ? 'Exec.' : 'Part.'}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredItems.map((item) => {
                const isOver = item.previsto > 0 && item.desvio < -0.01;
                const sharePct =
                  totalRealizado > 0 ? (item.realizado / totalRealizado) * 100 : 0;
                const grpLabel = getCategoryGroupLabel(item.category, customCategories);
                return (
                  <tr key={item.category} className="hover:bg-slate-50/70">
                    <td className="py-2.5 pl-6 pr-3">
                      <span className="font-semibold text-slate-900 block">
                        {item.category}
                      </span>
                      <span className="text-[11px] text-slate-500">{grpLabel}</span>
                    </td>
                    {hasCategoryBudgets && (
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-medium text-slate-800 whitespace-nowrap">
                        {formatCurrency(item.previsto)}
                      </td>
                    )}
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-950 whitespace-nowrap">
                      {formatCurrency(item.realizado)}
                    </td>
                    {hasCategoryBudgets && (
                      <td
                        className={`py-2.5 px-3 text-right font-mono tabular-nums font-medium whitespace-nowrap ${
                          item.previsto > 0
                            ? isOver
                              ? 'text-rose-700'
                              : 'text-emerald-700'
                            : 'text-slate-500'
                        }`}
                      >
                        {item.previsto > 0 ? formatSignedCurrency(item.desvio) : '—'}
                      </td>
                    )}
                    <td className="py-2.5 pl-3 pr-6 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      {item.previsto > 0
                        ? formatPercent(item.percentualExecutado)
                        : formatPercent(sharePct)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div key="grafico" className="tab-panel-enter p-6 flex-1 flex flex-col justify-between gap-6">
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 items-center">
            {/* Interactive Share Donut */}
            <div className="sm:col-span-5 min-w-0 flex flex-col items-center justify-center">
              <svg
                viewBox="0 0 140 140"
                className="w-full max-w-[340px] aspect-square h-auto select-none"
                role="img"
                aria-label="Distribuição percentual dos custos por natureza"
              >
                <circle
                  cx="70"
                  cy="70"
                  r="52"
                  fill="none"
                  stroke="#f1f5f9"
                  strokeWidth="16"
                />
                <g transform="rotate(-90 70 70)">
                  {donutSegments.map((seg) => {
                    const isSelected = selectedItem?.category === seg.category;
                    return (
                      <circle
                        key={seg.category}
                        cx="70"
                        cy="70"
                        r="52"
                        fill="none"
                        stroke={seg.color}
                        strokeWidth={isSelected ? 20 : 16}
                        strokeDasharray={seg.dashArray}
                        strokeDashoffset={seg.dashOffset}
                        className="cursor-pointer transition-all"
                        onMouseEnter={() => setActiveCategory(seg.category)}
                        onClick={() => setActiveCategory(seg.category)}
                      />
                    );
                  })}
                </g>
                <text
                  x="70"
                  y="64"
                  textAnchor="middle"
                  fill="#64748b"
                  fontSize="9.5"
                  fontWeight="600"
                >
                  {totalRealizado > 0 ? 'Valor Gasto' : 'Valor Previsto'}
                </text>
                <text
                  x="70"
                  y="81"
                  textAnchor="middle"
                  fill="#0f172a"
                  fontSize="12"
                  fontWeight="700"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {formatCompactCurrency(totalRealizado > 0 ? totalRealizado : totalPrevisto)}
                </text>
              </svg>
            </div>

            {/* Interactive Previsto vs Realizado Horizontal Bars */}
            <div className="sm:col-span-7 min-w-0 space-y-2.5 max-h-[360px] overflow-y-auto pr-1">
              {filteredItems.map((item, idx) => {
                const isSelected = selectedItem?.category === item.category;
                const prevW = Math.min(100, (item.previsto / maxCategoryVal) * 100);
                const realW = Math.min(100, (item.realizado / maxCategoryVal) * 100);
                const isOver = item.previsto > 0 && item.desvio < -0.01;
                const sharePct =
                  totalRealizado > 0 ? (item.realizado / totalRealizado) * 100 : 0;
                const dotColor = DONUT_PALETTE[idx % DONUT_PALETTE.length];

                return (
                  <button
                    key={item.category}
                    type="button"
                    onMouseEnter={() => setActiveCategory(item.category)}
                    onClick={() => setActiveCategory(item.category)}
                    className={`w-full text-left rounded-lg px-2.5 py-1.5 transition-colors ${
                      isSelected ? 'bg-slate-50 ring-1 ring-slate-200' : 'hover:bg-slate-50/70'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800 truncate">
                        <span
                          className="h-2 w-2 rounded-full shrink-0"
                          style={{ backgroundColor: dotColor }}
                          aria-hidden="true"
                        />
                        <span className="truncate">{item.category}</span>
                      </span>
                      <span className="font-mono text-[11px] tabular-nums text-slate-600 shrink-0">
                        <strong className={isOver ? 'text-rose-700' : 'text-slate-900'}>
                          {formatCompactCurrency(item.realizado)}
                        </strong>
                        {item.previsto > 0
                          ? ` / Previsto: ${formatCompactCurrency(item.previsto)}`
                          : ` (${formatPercent(sharePct)})`}
                      </span>
                    </div>
                    <div className="mt-1 space-y-1">
                      {hasCategoryBudgets && (
                        <div className="h-1.5 w-full rounded-xs bg-slate-100 overflow-hidden">
                          <div
                            className="h-full bg-slate-300"
                            style={{ width: `${prevW}%` }}
                          />
                        </div>
                      )}
                      <div className="h-1.5 w-full rounded-xs bg-slate-100 overflow-hidden">
                        <div
                          className={`h-full ${
                            isOver
                              ? 'bg-rose-600'
                              : item.previsto > 0 && item.percentualExecutado >= 90
                              ? 'bg-amber-600'
                              : 'bg-blue-700'
                          }`}
                          style={{
                            width: `${hasCategoryBudgets ? realW : sharePct}%`,
                          }}
                        />
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-600">
            <div className="flex flex-wrap items-center gap-4">
              {hasCategoryBudgets ? (
                <>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-xs bg-slate-300" aria-hidden="true" />
                    Valor Previsto
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-xs bg-blue-700" aria-hidden="true" />
                    Valor Gasto
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-xs bg-rose-600" aria-hidden="true" />
                    Acima do Valor Previsto
                  </span>
                </>
              ) : (
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-xs bg-blue-700" aria-hidden="true" />
                  Distribuição do Valor Gasto
                  {typeof totalGlobalBudget === 'number' && totalGlobalBudget > 0 && (
                    <span className="font-mono text-slate-500 ml-1">
                      · Valor Previsto: {formatCompactCurrency(totalGlobalBudget)}
                    </span>
                  )}
                </span>
              )}
            </div>
            <span className="text-[11px] text-slate-500">
              Clique ou passe o cursor para inspecionar
            </span>
          </div>
        </div>
      )}
      </>}
    </section>
  );
}
