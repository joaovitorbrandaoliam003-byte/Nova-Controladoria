import { moduleBrief, abc } from '../utils/strategyBrief';
import { StrategyOverview } from './StrategyOverview';
import React, { useEffect, useMemo, useState, useContext } from 'react';
import { ArrowRight, Download, Save, ChevronRight, Plus, Printer, RefreshCw } from 'lucide-react';
import type { Obra } from '../types/construction';
import type { CashRow } from '../utils/cashProjection';
import {
  analyze,
  latest,
  areas,
  date,
  type Area,
  type Filter,
  type Event,
  type RecordData,
} from '../utils/strategyAnalysis';
import { displayCell, exportStrategy, type Format } from '../utils/strategyExport';
import { ALL_CENTERS, norm } from '../utils/strategicMetrics';
import { canonicalCounterpartyName } from '../utils/counterparty';
import { OperationContext } from './OperationPanel';
import { planningClient } from './ManagementView';
import './strategy.css';

type Props = {
  onRefresh: () => void;
  refreshing: boolean;
  lastRead: string;
  staff?: import('../utils/strategyAnalysis').Worker[];
  area: Area;
  view: Obra;
  source: Obra;
  imports: CashRow[];
  works: Obra[];
  user: string;
  totals: { spend: number; budget: number; result: number; revenue: number };
  onOpen: (item: string) => void;
  children?: React.ReactNode;
};
const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(new Date());
const defaults = (): Filter => ({ from: '', to: '', item: '', party: '', center: ALL_CENTERS, ref: today() });
const empty: Event[] = [];
function legacyPlans(user: string, id: string) {
  const rows: Event[] = [];
  try {
    for (const key of Object.keys(localStorage)) {
      const prefix = 'nova-controladoria:planos:v1:';
      if (!key.startsWith(prefix)) continue;
      const [owner, work, center] = JSON.parse(key.slice(prefix.length));
      if (user !== owner || work !== id) continue;
      for (const p of JSON.parse(localStorage.getItem(key) || '[]')) {
        if (!p.id || typeof p.action !== 'string') continue;
        rows.push({
          obra_id: id,
          kind: 'action',
          subject: p.id,
          revision: 1,
          payload: {
            title: p.action,
            item: p.nature,
            center,
            owner: p.owner,
            due: p.due,
            status: p.status,
            note: 'Importado do plano local',
            estimate: p.estimate,
            realized: p.realized,
          },
        });
      }
    }
  } catch {
    /* Old local data stays untouched. */
  }
  return rows;
}
const questions = {
  controllership: 'Como está o resultado da obra?',
  treasury: 'Quando o caixa exige atenção?',
  audit: 'O que precisa de conferência?',
  cost: 'Quais itens explicam o desembolso?',
  suppliers: 'Onde concentramos as compras?',
  performance: 'O que precisa mudar na próxima obra?',
};
export function StrategyWorkspace({
  onRefresh,
  refreshing,
  lastRead,
  staff,
  area,
  view,
  source,
  imports,
  works,
  user,
  totals,
  onOpen,
  children,
}: Props) {
  const [f, set] = useState(defaults),
    [tab, choose] = useState(''),
    [query, search] = useState(''),
    [page, go] = useState(0);
  const [history, load] = useState<Event[]>(empty),
    [state, status] = useState('Carregando histórico…'),
    [version, reload] = useState(0);
  const [editing, edit] = useState<Event | null>(null),
    [busy, setBusy] = useState(false),
    [warning, warn] = useState(''),
    [advanced, expand] = useState(false);
  const ops = useContext(OperationContext);
  const [saved, showSaved] = useState(false);
  const id = view.id;
  useEffect(() => {
    let live = true;
    status('Carregando histórico…');
    (async () => {
      const db = await planningClient(),
        items: Event[] = [];
      for (let i = 0; live; i += 500) {
        const { data, error } = await db
          .from('obra_estrategia')
          .select('*')
          .eq('obra_id', id)
          .order('created_at', { ascending: false })
          .order('subject')
          .order('revision')
          .range(i, i + 499);
        if (error) throw error;
        items.push(...data);
        if (data.length < 500) break;
      }
      if (live) {
        load(items);
        status('');
      }
    })().catch(() => {
      if (live) status('Histórico indisponível. Recarregue antes de registrar alterações.');
    });
    return () => {
      live = false;
    };
  }, [id, version]);
  const data = useMemo(
    () => analyze(area, view, source, imports, f, history, works, ops?.ready ? ops.rows : [], totals, staff),
    [staff, ops?.ready, area, view, source, imports, f, history, works, ops?.rows, totals],
  );
  const [picked, pick] = useState('');
  const brief = useMemo(() => moduleBrief(data), [data]);
  const curve = useMemo(() => (area === 'cost' ? abc(data) : []), [area, data]);
  const point = curve.find((c) => c.name === picked) || curve[0];
  const sheet = data.sheets.find((t) => t.title === tab) ?? data.sheets[0];
  const records = useMemo(() => latest(history), [history]);
  const savedViews = [...records.values()].filter((e) => e.kind === 'snapshot' && e.payload.area === area);
  const legacy = useMemo(
    () =>
      area === 'performance' ? legacyPlans(user, id).filter((e) => !records.has('action:' + e.subject)) : [],
    [user, id, records, area],
  );
  const parties = useMemo(
    () =>
      [
        ...new Map(
          view.lancamentos
            .filter((e) => e.supplierOrClient)
            .map((e) => {
              const s = canonicalCounterpartyName(e.supplierOrClient);
              return [norm(s), s];
            }),
        ).values(),
      ].sort((a, b) => a.localeCompare(b, 'pt-BR')),
    [view],
  );
  const items = useMemo(
    () =>
      [
        ...new Set(
          [...view.lancamentos, ...(view.reportingPendingCosts || [])]
            .map((e) => e.costCategory || '')
            .filter(Boolean),
        ),
      ].sort((a, b) => a.localeCompare(b, 'pt-BR')),
    [view],
  );
  const result = sheet.rows
    .map((r, i) => ({ r, i }))
    .filter(({ r }) =>
      norm(query)
        .split(/\s+/)
        .every((w) => norm(r.join(' ')).includes(w)),
    );
  const per = 20,
    last = Math.max(0, Math.ceil(result.length / per) - 1),
    current = Math.min(last, page);
  const invalid = !!f.from && !!f.to && f.from > f.to;
  const clear = () => {
    go(0);
    search('');
    warn('');
  };
  const filter = (change: Partial<Filter>) => {
    pick('');
    set({ ...f, ...change });
    clear();
    expand(false);
  };
  const open = (title: string) => {
    clear();
    choose(title);
  };
  const reset = () => {
    pick('');
    set(defaults());
    open('');
    expand(false);
  };
  const summary = data.cards.map(([k, v]) => k + ' ' + v).join(' · ');
  const scoped = !!(f.item || f.party || f.from || f.to || f.center !== ALL_CENTERS);
  const visibleTables = query.trim()
    ? [{ ...sheet, rows: result.map((x) => x.r), note: (sheet.note || '') + ' Busca na tabela: ' + query }]
    : data.sheets;
  async function download(mode: Format, onlySheet = false) {
    setBusy(true);
    warn('');
    try {
      await exportStrategy(
        {
          ...data,
          scope: data.scope + ' · Ref. ' + date(f.ref),
          info: [
            ...data.info,
            ...(query.trim() && (onlySheet || mode === 'xlsx')
              ? ['A busca restringe a tabela. Indicadores consideram os filtros gerais.']
              : []),
          ],
        },
        onlySheet
          ? [visibleTables.find((t) => t.title === sheet.title) || sheet]
          : mode === 'xlsx'
            ? visibleTables
            : data.sheets,
        mode,
        { brief, curve, point, question: questions[area] },
      );
    } catch {
      warn('Não foi possível gerar o relatório. Tente novamente.');
    } finally {
      setBusy(false);
    }
  }
  async function write(events: Event[]) {
    setBusy(true);
    warn('');
    try {
      const db = await planningClient();
      const { data: created, error } = await db
        .from('obra_estrategia')
        .insert(
          events.map(({ obra_id, subject, revision, payload, kind }) => ({
            obra_id,
            subject,
            revision,
            payload,
            kind,
          })),
        )
        .select();
      if (error || created?.length !== events.length) throw error;
      load((prev) => [...created, ...prev]);
      edit(null);
      warn('Registro salvo no histórico da obra.');
    } catch {
      warn(
        'Não foi possível gravar. Confira seu acesso ou atualize o histórico para verificar outra revisão. O original foi preservado.',
      );
    } finally {
      setBusy(false);
    }
  }
  const start = (kind: Event['kind'], key: string, title: string, item = f.item) => {
    const old = records.get(kind + ':' + key);
    const payload: RecordData = old?.payload ?? {
      title,
      item,
      center: f.center,
      note: '',
      status: kind === 'audit' ? 'Em conferência' : kind === 'snapshot' ? 'Salva' : 'Aberta',
      ...(kind === 'snapshot' ? { area, scope: f, summary } : {}),
    };
    edit({ obra_id: id, kind, subject: key, revision: (old?.revision ?? 0) + 1, payload });
    warn('');
  };
  const input = (v: Partial<RecordData>) =>
    editing && edit({ ...editing, payload: { ...editing.payload, ...v } });
  const draft = editing?.payload;
  const action = editing?.kind === 'action';
  const detailsRef = React.useRef<HTMLDetailsElement>(null);
  const inspect = (title: string, term = '') => {
    open(title);
    search(title === 'Fluxo realizado' ? term.split('/').reverse().join('-') : term);
    if (detailsRef.current) {
      detailsRef.current.open = true;
      detailsRef.current.scrollIntoView({ block: 'start', behavior: 'smooth' });
    }
  };
  const pending = state !== '' || busy;
  const canExport = !refreshing && !busy && !invalid && !(state && ['audit', 'performance'].includes(area));
  return (
    <section className="strategy" aria-label={areas[area]}>
      <header>
        <div className="st-line">
          <div>
            <small>
              {areas[area]} · {view.code}
            </small>
            <h1>{questions[area]}</h1>
          </div>
          <div className="st-line">
            <button disabled={!canExport} className="st-main" onClick={() => download('executive')}>
              <Download />
              PDF do dashboard
            </button>
            <button onClick={() => showSaved(!saved)}>Análises salvas ({savedViews.length})</button>
            <button
              disabled={pending || invalid}
              onClick={() => start('snapshot', crypto.randomUUID(), areas[area] + ' · ' + date(today()))}
            >
              <Save />
              Salvar análise
            </button>
          </div>
        </div>
        <details className="st-filter">
          <summary>{scoped ? 'Editar filtros ativos' : 'Filtrar período, centro ou item'}</summary>
          <div className="st-grid">
            <label>
              Centro de custo
              <select value={f.center} onChange={(e) => filter({ center: e.target.value })}>
                <option value={ALL_CENTERS}>Todos os centros</option>
                {view.costCenters.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} · {c.name}
                  </option>
                ))}
                <option value="__unassigned__">Sem centro identificado</option>
              </select>
            </label>
            <label>
              Item do orçamento
              <select value={f.item} onChange={(e) => filter({ item: e.target.value })}>
                <option value="">Todos os itens</option>
                {items.map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
            {(area === 'suppliers' || (area === 'cost' && f.party)) && (
              <label>
                Fornecedor
                <select value={f.party} onChange={(e) => filter({ party: e.target.value })}>
                  <option value="">Todos os fornecedores</option>
                  {parties.map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </label>
            )}
            <label>
              De
              <input type="date" value={f.from} onChange={(e) => filter({ from: e.target.value })} />
            </label>
            <label>
              Até
              <input type="date" value={f.to} onChange={(e) => filter({ to: e.target.value })} />
            </label>
            {['treasury', 'performance'].includes(area) && (
              <label>
                Referência
                <input
                  type="date"
                  value={f.ref}
                  onChange={(e) => filter({ ref: e.target.value || today() })}
                />
              </label>
            )}
            <button onClick={reset}>Limpar filtros</button>
          </div>
        </details>
        <div className="st-line">
          <span>
            {data.scope}
            {lastRead ? ' · Atualizado às ' + lastRead : ''}
          </span>
          <button
            disabled={busy || refreshing}
            onClick={() => {
              onRefresh();
              reload((v) => v + 1);
            }}
          >
            <RefreshCw />
            {refreshing ? 'Atualizando…' : 'Atualizar dados'}
          </button>
        </div>
        {state && <p role="status">{state}</p>}
        {saved && (
          <div>
            {!savedViews.length && <p>Nenhuma análise salva neste módulo.</p>}
            {savedViews.map(({ subject, payload: p, created_at }) => (
              <article key={subject}>
                <b>
                  {p.title} · {date(created_at)}
                </b>
                <p>{p.summary}</p>
                <p>{p.note}</p>
                <button
                  onClick={() => {
                    if (p.scope) set(p.scope);
                    open('');
                    showSaved(false);
                    expand(false);
                  }}
                >
                  Aplicar filtros aos dados atuais
                </button>
              </article>
            ))}
          </div>
        )}
      </header>
      {invalid ? (
        <p role="alert">A data inicial deve ser anterior ou igual à final.</p>
      ) : (
        <>
          <div className="st-cards">
            {data.cards.map(([name, v]) => (
              <article key={name}>
                <span>{name}</span>
                <b>{v}</b>
              </article>
            ))}
          </div>
          {data.info
            .filter((msg) => msg.startsWith('Conferir diferença') || msg.startsWith('Recorte parcial'))
            .map((msg) => (
              <aside key={msg}>{msg}</aside>
            ))}
          <StrategyOverview
            key={JSON.stringify(f)}
            area={area}
            data={data}
            inspect={inspect}
            model={{ brief, curve, point, question: questions[area] }}
            pick={pick}
          />
          <article>
            <div className="st-line">
              <h2>Outros formatos</h2>
              <div className="st-line">
                {(
                  [
                    ['xlsx', 'Excel'],
                    ['print', 'Imprimir'],
                  ] as const
                ).map(([mode, label]) => (
                  <button key={mode} disabled={!canExport} onClick={() => download(mode)}>
                    {mode === 'print' ? <Printer /> : <Download />}
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <p>
              {query.trim()
                ? 'O PDF reproduz o dashboard. O Excel respeita a pesquisa da tabela.'
                : 'PDF e impressão mostram o dashboard e, quando houver, uma página de análise complementar. O Excel mantém todas as linhas.'}
            </p>
          </article>
          {area === 'performance' && (
            <article>
              <div className="st-line">
                <h2>Plano compartilhado da obra</h2>
                <button
                  className="st-main"
                  disabled={pending}
                  onClick={() => start('action', crypto.randomUUID(), '')}
                >
                  <Plus />
                  Nova ação
                </button>
              </div>
              {legacy.length > 0 && (
                <aside>
                  {legacy.length} {legacy.length === 1 ? 'ação local disponível' : 'ações locais disponíveis'}{' '}
                  neste navegador. A importação mantém a cópia local e compartilha as ações com quem tem
                  acesso financeiro à obra.{' '}
                  <button disabled={pending} onClick={() => write(legacy)}>
                    Importar ações locais
                  </button>
                </aside>
              )}
            </article>
          )}
          <details className="st-details st-tables" ref={detailsRef}>
            <summary>Consultar tabelas e lançamentos</summary>
            <article>
              <nav>
                {data.sheets.map((t) => (
                  <button key={t.title} aria-pressed={sheet === t} onClick={() => open(t.title)}>
                    {t.title} <small>{t.rows.length}</small>
                  </button>
                ))}
              </nav>
              <div className="st-line">
                <h2>
                  {sheet.title} · {result.length}
                </h2>
                <div className="st-line">
                  <button disabled={!canExport} onClick={() => download('xlsx', true)}>
                    Excel desta tabela
                  </button>
                </div>
                <input
                  type="search"
                  placeholder="Buscar nesta tabela"
                  aria-label="Buscar nesta tabela"
                  value={query}
                  onChange={(e) => {
                    search(e.target.value);
                    go(0);
                  }}
                />
              </div>
              {sheet.note && <p>{sheet.note}</p>}
              <div className="st-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Detalhes</th>
                      {sheet.cols.map((c) => (
                        <th key={c}>{c}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {result.slice(current * per, current * per + per).map(({ r, i }) => {
                      const key = sheet.keys?.[i],
                        nature = sheet.cols[0] === 'Item do orçamento' ? String(r[0]) : '';
                      const isIssue = sheet.title === 'Ocorrências';
                      return (
                        <tr key={i}>
                          <td>
                            {key ? (
                              <button
                                disabled={pending}
                                onClick={() =>
                                  start(
                                    isIssue ? 'audit' : 'action',
                                    key,
                                    isIssue ? r[1] + ' · ' + r[3] + ' · ' + r[2] : String(r[4]),
                                    String(r[isIssue ? 5 : 3]),
                                  )
                                }
                              >
                                {isIssue ? 'Conferir' : 'Editar'}
                              </button>
                            ) : nature ? (
                              <>
                                <button
                                  onClick={() => {
                                    filter({ item: nature });
                                    choose('Lançamentos');
                                  }}
                                >
                                  Detalhar
                                  <ChevronRight />
                                </button>
                                {area === 'performance' && (
                                  <button
                                    disabled={pending}
                                    onClick={() => start('action', crypto.randomUUID(), String(r[4]), nature)}
                                  >
                                    Planejar
                                  </button>
                                )}
                              </>
                            ) : sheet.title === 'Pendências por tipo' ? (
                              <button
                                onClick={() => {
                                  open('Ocorrências');
                                  search(String(r[0]));
                                }}
                              >
                                Ver casos
                              </button>
                            ) : sheet.title === 'Fornecedores' ? (
                              <button
                                onClick={() => {
                                  filter({ party: String(r[0]) });
                                  choose('Lançamentos');
                                }}
                              >
                                Pagamentos
                                <ArrowRight />
                              </button>
                            ) : sheet.title === 'Lançamentos' && r[2] !== '—' ? (
                              <button onClick={() => onOpen(String(r[2]))}>Abrir item</button>
                            ) : (
                              i + 1
                            )}
                          </td>
                          {r.map((v, j) => (
                            <td key={j} className={typeof v === 'number' ? 'st-num' : ''}>
                              {displayCell(v, sheet.cols[j])}
                            </td>
                          ))}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {!result.length && <p>Nenhum registro neste recorte. Confira o período e os filtros.</p>}
              {last > 0 && (
                <div className="st-line">
                  <button disabled={!current} onClick={() => go(current - 1)}>
                    Anterior
                  </button>
                  {current + 1} de {last + 1}
                  <button disabled={current >= last} onClick={() => go(current + 1)}>
                    Próxima
                  </button>
                </div>
              )}
            </article>
          </details>
          {children && !scoped && !(area === 'cost' && view.modality === 'hh' && !totals.budget) && (
            <article>
              <button onClick={() => expand(!advanced)} aria-expanded={advanced}>
                {advanced ? 'Recolher' : 'Abrir'} painéis complementares
              </button>
              {advanced && <div className="st-old">{children}</div>}
            </article>
          )}
        </>
      )}
      {warning && !editing && <aside role="status">{warning}</aside>}
      {editing && draft && (
        <dialog
          ref={(d) => {
            if (d && !d.open) d.showModal();
          }}
          onCancel={() => edit(null)}
          aria-label="Registro de gestão"
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (
                !draft.title?.trim() ||
                (!action && !draft.note.trim()) ||
                (action && !draft.owner?.trim())
              ) {
                warn('Preencha os campos obrigatórios.');
                return;
              }
              write([editing]);
            }}
          >
            <h2>
              {action
                ? 'Plano de ação'
                : editing.kind === 'audit'
                  ? 'Conferência financeira'
                  : 'Salvar indicadores e filtros'}
            </h2>
            <label>
              {action ? 'Ação' : 'Título'}
              <input
                required
                readOnly={editing.kind === 'audit'}
                value={draft.title || ''}
                onChange={(e) => input({ title: e.target.value })}
              />
            </label>
            {action && (
              <>
                <label>
                  Item do orçamento
                  <select value={draft.item || ''} onChange={(e) => input({ item: e.target.value })}>
                    <option value="">Geral</option>
                    {items.map((i) => (
                      <option key={i}>{i}</option>
                    ))}
                  </select>
                </label>
                <div className="st-grid">
                  <label>
                    Responsável
                    <input
                      required
                      value={draft.owner || ''}
                      onChange={(e) => input({ owner: e.target.value })}
                    />
                  </label>
                  <label>
                    Prazo
                    <input
                      type="date"
                      required
                      value={draft.due || ''}
                      onChange={(e) => input({ due: e.target.value })}
                    />
                  </label>
                  {(['estimate', 'realized'] as const).map((k) => (
                    <label key={k}>
                      {k === 'estimate' ? 'Economia estimada' : 'Economia declarada'} (R$)
                      <input
                        type="number"
                        min="0"
                        step=".01"
                        value={draft[k] ?? ''}
                        onChange={(e) => input({ [k]: +e.target.value })}
                      />
                    </label>
                  ))}
                </div>
                <label>
                  Evidência da economia
                  <input
                    placeholder="Documento ou referência para conferência"
                    value={draft.evidence || ''}
                    onChange={(e) => input({ evidence: e.target.value })}
                  />
                </label>
              </>
            )}
            {editing.kind !== 'snapshot' && (
              <label>
                Situação
                <select value={draft.status} onChange={(e) => input({ status: e.target.value })}>
                  {(action
                    ? ['Aberta', 'Em andamento', 'Concluída', 'Arquivada']
                    : ['Pendente', 'Em conferência', 'Justificada', 'Resolvida']
                  ).map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </label>
            )}
            <label>
              {action ? 'Lição aprendida ou observação' : 'Justificativa ou observação'}
              <textarea
                required={!action}
                value={draft.note}
                onChange={(e) => input({ note: e.target.value })}
              />
            </label>
            <p>
              Compartilhado com a equipe financeira da obra. O histórico mantém as revisões. Nenhum lançamento
              será alterado.
            </p>
            {warning && <p role="alert">{warning}</p>}
            <div className="st-line">
              <button type="button" disabled={busy} onClick={() => edit(null)}>
                Cancelar
              </button>
              <button className="st-main" disabled={pending}>
                Salvar registro
              </button>
            </div>
          </form>
        </dialog>
      )}
    </section>
  );
}
