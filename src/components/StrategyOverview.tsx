import { focus } from '../utils/strategyFocus';
import React from 'react';
import { ArrowRight } from 'lucide-react';
import { type DashboardModel, percent, abcColors } from '../utils/strategyBrief';
import type { Area, Analysis } from '../utils/strategyAnalysis';
import { formatCurrency } from '../utils/finance';

type Props = {
  model: DashboardModel;
  pick: (name: string) => void;
  data: Analysis;
  area: Area;
  inspect: (sheet: string, query?: string) => void;
};
export function StrategyOverview({ data, area, inspect, model, pick }: Props) {
  const extra = focus(data);
  const { brief: b, curve } = model;
  const v = model.point || curve[0];
  const h = Math.max(10, Math.ceil(Math.max(...curve.map((c) => c.share)) / 10) * 10);
  const step = 500 / Math.max(1, curve.length);
  const x = (i: number) => 44 + step * (i + 0.5);
  const y = (acc: number) => 182 - acc * 1.55;
  const max = Math.max(0, ...b.bars.slice(0, 5).map((r) => Math.abs(r.value)));
  const dest =
    area === 'audit'
      ? 'Ocorrências'
      : area === 'suppliers'
        ? 'Fornecedores'
        : area === 'treasury'
          ? b.heading.startsWith('Fluxo')
            ? 'Fluxo realizado'
            : 'Compromissos'
          : area === 'performance' && b.heading.startsWith('Ações')
            ? 'Plano de ação'
            : b.heading.startsWith('Desvios') || b.heading.startsWith('Maiores desvios')
              ? 'Prioridades'
              : data.sheets.some((t) => t.title === 'Orçamento por item')
                ? 'Orçamento por item'
                : 'Desembolsos por item';
  const table = curve.length ? 'Curva ABC' : dest;
  return (
    <>
      <div className="st-overview">
        <article>
          <div className="st-line">
            <h2>{curve.length ? 'Curva ABC · Desembolsos' : b.heading}</h2>
            <button onClick={() => inspect(table)}>
              Ver tabela <ArrowRight />
            </button>
          </div>
          {curve.length > 0 ? (
            <div>
              <div className="st-key">
                {abcColors.map((color, i) => (
                  <span key={color}>
                    <i style={{ background: color }} />
                    Classe {'ABC'[i]} · {curve.filter((c) => c.color === color).length}
                  </span>
                ))}
                <span>━ % acumulado</span>
              </div>
              <svg
                viewBox="0 0 596 208"
                role="img"
                aria-label="Participação por item, em ordem decrescente, e percentual acumulado"
                style={{ width: '100%', maxHeight: 225 }}
              >
                {[0, 0.5, 1].map((n) => (
                  <g key={n}>
                    <line x1="44" x2="544" y1={y(n * 100)} y2={y(n * 100)} stroke="#d9e4ee" />
                    <text x="37" textAnchor="end" y={y(n * 100) + 4}>
                      {n * h}%
                    </text>
                    <text x="551" y={y(n * 100) + 4}>
                      {n * 100}%
                    </text>
                  </g>
                ))}
                {curve.map((r, i) => (
                  <rect
                    key={i}
                    fill={r.color}
                    x={x(i) - Math.min(28, step * 0.38)}
                    y={y((r.share / h) * 100)}
                    width={Math.min(56, step * 0.76)}
                    height={(155 * r.share) / h}
                  />
                ))}
                <polyline
                  points={'44,182 ' + curve.map((r, i) => x(i) + ',' + y(r.acc)).join(' ')}
                  stroke="#132744"
                  strokeWidth="2.5"
                  fill="none"
                />
                <circle
                  cx={x(curve.indexOf(v))}
                  cy={y(v.acc)}
                  r="5"
                  fill="#fff"
                  stroke="#132744"
                  strokeWidth="3"
                />
                {curve.map((r, i) => (
                  <rect
                    key={i}
                    x={44 + step * i}
                    width={step}
                    height="192"
                    fill="transparent"
                    onClick={() => pick(r.name)}
                    style={{ cursor: 'pointer' }}
                  >
                    <title>{r.name + ' · ' + percent(r.share)}</title>
                  </rect>
                ))}
              </svg>
              <div className="st-inspect">
                <select
                  aria-label="Item da curva ABC"
                  value={curve.indexOf(v)}
                  onChange={(e) => pick(curve[+e.target.value].name)}
                >
                  {curve.map((c, i) => (
                    <option key={i} value={i}>
                      {i + 1}. {c.name}
                    </option>
                  ))}
                </select>
                <b>{formatCurrency(v.value)}</b>
                <span>
                  {percent(v.share)} do total · {percent(v.acc)} acumulado
                </span>
                <button onClick={() => inspect('Lançamentos', v.name)}>Ver baixas</button>
              </div>
              <p>A até atingir 80% · B até 95% · C restante. Somente itens positivos.</p>
            </div>
          ) : (
            <>
              {b.bars.slice(0, 5).map((r, i) => (
                <button className="st-bar" key={i} onClick={() => inspect(dest, r.name)}>
                  <b>{r.name}</b>
                  <strong style={{ color: r.warning ? '#ae381b' : '#184eb4' }}>{r.label}</strong>
                  <span>{r.hint}</span>
                  {max > 0 && (
                    <i
                      style={{
                        width: (Math.abs(r.value) / max) * 100 + '%',
                        background: r.warning ? '#cf5032' : '#2156bd',
                      }}
                    />
                  )}
                </button>
              ))}
              {!b.bars.length && <p>Nenhum registro neste recorte.</p>}
              <p>{b.note}</p>
            </>
          )}
        </article>
        <article className="st-decision">
          <small>PONTO DE ATENÇÃO</small>
          <h2>{b.title}</h2>
          <p>{b.detail}</p>
          <hr />
          <small>PRÓXIMA AÇÃO</small>
          <p>{b.action}</p>
          <button onClick={() => inspect(area === 'performance' ? 'Plano de ação' : table)}>
            Consultar detalhes <ArrowRight />
          </button>
        </article>
      </div>
      {extra.panels.length > 0 && (
        <details className="st-details">
          <summary>{extra.heading} · ver análise complementar</summary>
          <article>
            {extra.summary.length > 0 && (
              <div className="st-cards">
                {extra.summary.map((s) => (
                  <article key={s.label}>
                    <span>{s.label}</span>
                    <b>{s.value}</b>
                    <span>{s.extra}</span>
                  </article>
                ))}
              </div>
            )}
            <div className="st-focus">
              {extra.panels.map((p) => (
                <section key={p.label}>
                  <h2>{p.label}</h2>
                  <p>{p.caption}</p>
                  {p.items.map((r, i) => (
                    <div key={i} className="st-focus-line">
                      <div className="st-line">
                        <b>{r.name}</b>
                        <strong style={{ color: r.alert ? '#b4372b' : '#2051bf' }}>{r.value}</strong>
                      </div>
                      <span>{r.explain}</span>
                      {r.size > 0 && (
                        <div
                          style={{
                            height: 4,
                            marginTop: 5,
                            background: r.alert ? '#b4372b' : '#2051bf',
                            width: (r.size / Math.max(...p.items.map((v) => v.size))) * 100 + '%',
                          }}
                        />
                      )}
                    </div>
                  ))}
                </section>
              ))}
            </div>
            <p>{extra.note}</p>
          </article>
        </details>
      )}
    </>
  );
}
