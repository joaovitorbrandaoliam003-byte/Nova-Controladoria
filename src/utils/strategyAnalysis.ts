import type { Lancamento as Entry, Obra } from '../types/construction';
import { type CashRow, resolveImportedCostNature, isTaxPassThroughNature } from './cashProjection';
import {
  norm,
  toCents as cents,
  scopeEntries,
  scopeImported,
  ALL_CENTERS,
  treasuryMetrics,
  supplierMetrics,
  strategicLabels,
  type StrategicModule,
} from './strategicMetrics';
import { computePortfolioKpiMetrics, formatCurrency } from './finance';
import { budgetForCenter } from './strategicScope';
import { diagnoseCosts, suggestedInvestigation } from './costIntelligence';
import { buildPurchaseIntelligence } from './purchaseIntelligence';
import { advanceEntry, repaymentEntry, invoiceNumber, bankPosition, isAdvance } from './advances';
import { current, production, report as projection, type Revision, modeName } from './operation';
import { canonicalCounterpartyName } from './counterparty';

export type Worker = { funcionario: string; competencia: string; natureza: string; valor: number };
export type Area = StrategicModule | 'cost';
export const areas = { ...strategicLabels, cost: 'Inteligência de Custos' };
export type Filter = { center: string; from: string; to: string; item: string; party: string; ref: string };
export type RecordData = {
  status: string;
  note: string;
  owner?: string;
  due?: string;
  estimate?: number;
  realized?: number;
  evidence?: string;
  item?: string;
  center?: string;
  title?: string;
  scope?: Filter;
  area?: Area;
  summary?: string;
};
export type Event = {
  obra_id: string;
  kind: 'audit' | 'action' | 'snapshot';
  subject: string;
  revision: number;
  payload: RecordData;
  author?: string;
  created_at?: string;
};
export type Cell = string | number;
export type Sheet = { title: string; cols: string[]; rows: Cell[][]; keys?: string[]; note?: string };
export const money = (c: number) => formatCurrency(c / 100);
export const date = (s?: string) => (s ? s.slice(0, 10).split('-').reverse().join('/') : '—');
const pct = (n: number, d: number) =>
  d > 0 ? ((100 * n) / d).toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + '%' : '—';
export const latest = (events: Event[]) => {
  const map = new Map<string, Event>();
  for (const e of events) {
    const k = e.kind + ':' + e.subject;
    if ((map.get(k)?.revision ?? 0) < e.revision) map.set(k, e);
  }
  return map;
};
const clean = (s: string) => norm(s).replace(/[^a-z0-9]/g, '');
const party = (s: string) => norm(canonicalCounterpartyName(s || ''));
const person = (s: string) => party((s || '').split(' — ')[0]);
const doc = (s: string) => clean(invoiceNumber(s || ''));
const valid = (d: string) => !!d && !['sn', '0', 'na', 'semdocumento'].includes(d);
export const inside = (d: string, f: Filter) => (!f.from || d >= f.from) && (!f.to || d <= f.to);
const kind = (e: Entry) => (e.type === 'receita' ? 'Recebimento' : 'Desembolso');
const origin = (e: Entry) =>
  e.id.startsWith('imported-cash:')
    ? 'Importação'
    : e.description?.startsWith('Baixa gerencial pela planilha')
      ? 'Folha'
      : 'Manual';
export function investigate(
  raw: Obra,
  imports: CashRow[],
  view: Obra,
  f: Filter,
  _paid: Entry[],
  events: Event[],
) {
  const known = latest(events);
  const findings: {
    key: string;
    type: string;
    name: string;
    value: number;
    detail: string;
    item: string;
    status: string;
    note: string;
    day: string;
  }[] = [];
  const record = (
    key: string,
    type: string,
    name: string,
    value: number,
    detail: string,
    item: string,
    day: string,
  ) => {
    if (!inside(day, f) || (f.item && item !== f.item) || (f.party && party(name) !== party(f.party))) return;
    key = [key, day, value, item].join('|').slice(0, 480);
    const saved = known.get('audit:' + key)?.payload;
    findings.push({
      key,
      type,
      name,
      value,
      detail,
      item,
      day,
      status: saved?.status || 'Pendente',
      note: saved?.note || '',
    });
  };
  const amounts = new Map<string, number>();
  const groups = new Map<
    string,
    {
      id: string;
      day: string;
      document: string;
      title: string;
      source: string;
      name: string;
      item: string;
      plan: string;
    }[]
  >();
  const add = (
    id: string,
    day: string,
    document: string,
    title: string,
    source: string,
    name: string,
    item: string,
    plan: string,
    v: number,
    credit: boolean,
  ) => {
    if (!v) return;
    amounts.set(id, v);
    const desc = [document, title, source].filter(Boolean).join(' · ');
    if (v < 0) record('rev:' + id, 'Estorno a vincular', name, v, desc, item, day);
    if (!valid(doc(document))) record('doc:' + id, 'Sem documento', name, v, desc, item, day);
    if (!credit && (!item || norm(item) === 'a classificar'))
      record('nat:' + id, 'A classificar', name, v, desc, item || 'A classificar', day);
    if (v < 0 || !party(name)) return;
    const k = JSON.stringify([party(name), credit, v]);
    const list = groups.get(k) ?? [];
    list.push({ id, day, document, title, source, name, item, plan });
    groups.set(k, list);
  };
  const credits = new Map<string, CashRow[]>();
  for (const r of imports) {
    const nature = resolveImportedCostNature(raw, r);
    if (cents(r.debito) && !isTaxPassThroughNature(nature)) {
      add(
        r.id,
        r.data_baixa,
        r.documento,
        r.titulo_parcela,
        'Importado',
        r.contraparte,
        nature,
        r.codigo_plano,
        cents(r.debito),
        false,
      );
      if (norm(r.categoria_controladoria) !== norm(r.item_orcamento))
        record(
          'pair:' + r.id,
          'Natureza e item divergentes',
          r.contraparte,
          cents(r.debito),
          [r.categoria_controladoria || '—', r.item_orcamento || '—', r.documento].join(' · '),
          nature,
          r.data_baixa,
        );
    }
    if (cents(r.credito)) {
      add(
        'c:' + r.id,
        r.data_baixa,
        r.documento,
        r.titulo_parcela,
        'Importado',
        r.contraparte,
        r.categoria_controladoria || 'Recebimento',
        r.codigo_plano,
        cents(r.credito),
        true,
      );
      const k = doc(r.documento);
      if (valid(k) && !isAdvance(r)) credits.set(k, [...(credits.get(k) ?? []), r]);
    }
  }
  const included = new Set(view.lancamentos.map((e) => e.id));
  for (const e of scopeEntries(raw, raw.lancamentos, f.center)) {
    if (e.type === 'custo_previsto') continue;
    const value = cents(
      e.type === 'receita'
        ? (e.receivedAmount ?? (e.status === 'Pago' ? e.amount : 0))
        : e.status === 'Pago'
          ? e.amount
          : 0,
    );
    if (!value) continue;
    const day = e.settlementDate || e.date,
      item = e.costCategory || 'A classificar';
    if (e.description?.startsWith('Baixa gerencial pela planilha')) {
      const key = 'folha:' + e.id;
      const rows = imports.filter(
        (r) => person(r.contraparte) === person(e.supplierOrClient) && cents(r.debito) === value,
      );
      const matches = rows.map((r) => r.documento + ' ' + date(r.data_baixa)).join(', ');
      if (
        rows.some((r) => {
          const m = /FPG (\d{2}\.\d{2})/.exec(r.descricao_controladoria || '');
          const c = /CCH[. ]([a-z]{3})\/(\d{4})/i.exec(r.documento || '');
          const month = c
            ? 'jan fev mar abr mai jun jul ago set out nov dez'.split(' ').indexOf(norm(c[1])) + 1
            : 0;
          const period = m?.[1] || (month && c ? c[2].slice(-2) + '.' + String(month).padStart(2, '0') : '');
          return !period || e.documentNumber?.includes(period);
        })
      )
        record(
          key,
          'Folha · conferir competência',
          e.supplierOrClient,
          value,
          e.documentNumber + ' · mesmo valor em ' + matches + ' · verificar competência antes de decidir',
          item,
          day,
        );
      continue;
    }
    add(
      e.id,
      day,
      e.documentNumber,
      '',
      included.has(e.id) ? 'Manual' : 'Manual já compensado',
      e.supplierOrClient,
      item,
      '',
      value,
      e.type === 'receita',
    );
  }
  for (const list of groups.values()) {
    list.sort((a, b) => a.day.localeCompare(b.day) || a.id.localeCompare(b.id));
    for (let i = 1; i < list.length; i++) {
      const b = list[i];
      for (let j = i - 1; j >= 0; j--) {
        const a = list[j],
          sameDoc = valid(doc(a.document)) && doc(a.document) === doc(b.document);
        const gap = (Date.parse(b.day) - Date.parse(a.day)) / 86400000;
        if (!sameDoc && !(gap <= 7 && (!valid(doc(a.document)) || !valid(doc(b.document))))) continue;
        if (a.title && b.title && a.title !== b.title && a.source === b.source) continue;
        const exact = sameDoc && gap === 0 && a.plan === b.plan && a.title === b.title;
        const cross = a.source !== b.source;
        const detail = [a, b]
          .map((x) => [x.source, date(x.day), x.document, x.title].filter(Boolean).join(' · '))
          .join(' / ');
        const amount = amounts.get(b.id) ?? 0;
        record(
          'dup:' + a.id + ':' + b.id,
          cross ? 'Manual × importado' : exact ? 'Coincidência exata' : 'Possível duplicidade',
          b.name,
          amount,
          detail,
          b.item,
          b.day,
        );
        break;
      }
    }
  }
  if (f.center === ALL_CENTERS && !f.item && !f.party) {
    const accounts = bankPosition(
      view.lancamentos.filter((e) => !f.to || e.date <= f.to),
      'all',
    );
    for (const b of accounts.details) {
      if (!b.remaining && b.returned <= b.principal) continue;
      const item = 'Adiantamento de Empreitada Global';
      record(
        'bank:' + b.nf,
        'Conferir liquidação bancária',
        'NF ' + b.nf,
        Math.abs(b.principal - b.returned),
        'Cliente ' + money(b.customer) + ' · devolução ' + money(b.returned),
        item,
        b.date,
      );
    }
  }
  if (f.center === ALL_CENTERS)
    for (const e of view.reportingPendingReceipts ?? []) {
      const hits = credits.get(doc(e.documentNumber));
      if (hits?.length)
        record(
          'nf:' + e.id,
          'NF aberta com crédito',
          e.supplierOrClient,
          cents(e.receivableAmount),
          e.documentNumber + ' · conferir pagamentos parciais e cliente',
          e.costCategory || 'Recebimento',
          e.receivableDate || e.date,
        );
    }
  return findings.sort(
    (a, b) =>
      Number(/Resolvida|Justificada/.test(a.status)) - Number(/Resolvida|Justificada/.test(b.status)) ||
      Math.abs(b.value) - Math.abs(a.value),
  );
}
export function analyze(
  area: Area,
  view: Obra,
  raw: Obra,
  imports: CashRow[],
  f: Filter,
  events: Event[],
  works: Obra[],
  plans: Revision[],
  dashboard: { spend: number; revenue: number; result: number; budget: number },
  staff?: Worker[],
) {
  const all = f.center === ALL_CENTERS && !f.item && !f.party && !f.from && !f.to;
  const partial = !!(f.item || f.party || f.center !== ALL_CENTERS);
  const byItem = (e: Entry) => !f.item || e.costCategory === f.item;
  const matches = (e: Entry) => byItem(e) && (!f.party || party(e.supplierOrClient) === party(f.party));
  const entries = scopeEntries(view, view.lancamentos, f.center).filter(
    (e) => matches(e) && e.status === 'Pago' && e.type !== 'custo_previsto' && inside(e.date, f),
  );
  const rawRows = scopeImported(raw, imports, f.center);
  const filtered = rawRows.filter(
    (r) =>
      inside(r.data_baixa, f) &&
      (!f.party || party(r.contraparte) === party(f.party)) &&
      (!f.item || resolveImportedCostNature(raw, r) === f.item),
  );
  const costs = entries.filter((e) => e.type === 'custo_realizado');
  const budgets = budgetForCenter(view, f.center).filter((b) => !f.item || f.item === b.category);
  const report = diagnoseCosts(budgets, entries, view.costCenters);
  const pending = scopeEntries(
    view,
    [...(view.reportingPendingReceipts ?? []), ...(view.reportingPendingCosts ?? [])],
    f.center,
  ).filter((e) => matches(e) && inside(e.receivableDate || e.dueDate || e.date, f));
  const t = treasuryMetrics(entries, pending, f.ref);
  const sum = (es: Entry[]) => es.reduce((a, e) => a + cents(e.amount), 0);
  const spend = sum(costs),
    income = sum(entries.filter((e) => e.type === 'receita'));
  const reserve = bankPosition(
    view.lancamentos.filter((e) => !f.to || e.date <= f.to),
    'all',
  );
  const outcome = all ? cents(dashboard.result) : income - spend;
  const budget = all ? cents(dashboard.budget) : report.totalBudgetCents;
  const sheets: Sheet[] = [];
  const add = (title: string, cols: string[], rows: Cell[][], note?: string, keys?: string[]) =>
    sheets.push({ title, cols, rows, note, keys });
  let cards: [string, string][] = [];
  const info: string[] = [];
  const figures = (label: string, v: number): [string, string] => [label, money(v)];
  const balances = report.rows
    .slice()
    .sort((a, b) => b.exposureCents - a.exposureCents || b.spentCents - a.spentCents);
  const measuredOnly =
    (view.contractMode === 'variable' || view.modality === 'hh' || view.modality === 'unit') &&
    !budgetForCenter(view, ALL_CENTERS).some((b) => b.previsto > 0);
  const priorities = measuredOnly ? [] : balances.filter((b) => b.exposureCents > 0);
  const check =
    all &&
    [
      spend !== cents(dashboard.spend) ? 'desembolsos' : '',
      income !== cents(dashboard.revenue) ? 'recebimentos' : '',
      report.totalSpentCents !== spend ? 'soma dos itens' : '',
      budget !== report.totalBudgetCents ? 'verba por item' : '',
    ].filter(Boolean);
  if (check && check.length) info.push('Conferir diferença com o painel em ' + check.join(', ') + '.');
  const plansNow = latest(events);
  const actions = [...plansNow.values()].filter(
    (e) =>
      e.kind === 'action' &&
      e.payload.status !== 'Arquivada' &&
      (!f.item || e.payload.item === f.item) &&
      (f.center === ALL_CENTERS || e.payload.center === f.center) &&
      inside(e.payload.due || '', f),
  );
  const dates = entries.slice().sort((a, b) => b.date.localeCompare(a.date));
  const net = (v: number) => v / 100;
  const rec = entries.filter((e) => e.type === 'receita' && !advanceEntry(e));
  const paidByInvoice = new Map<string, Entry[]>();
  for (const e of rec) {
    const k = doc(e.documentNumber);
    if (valid(k)) paidByInvoice.set(k, [...(paidByInvoice.get(k) ?? []), e]);
  }
  const sourceById = new Map(rawRows.map((r) => ['imported-cash:' + r.id + ':debito', r]));
  const booked = entries.filter((e) => e.description?.startsWith('Baixa gerencial pela planilha'));
  if (measuredOnly && ['controllership', 'cost', 'performance'].includes(area))
    info.push('Obra por medição sem verba global. Acompanhe a evolução dos desembolsos e as medições.');
  if (area === 'audit') {
    const issues = investigate(raw, rawRows, view, f, entries, events);
    const open = issues.filter((i) => !['Resolvida', 'Justificada'].includes(i.status));
    cards = [
      ['Pendentes de revisão', String(open.length)],
      ['Coincidências', String(open.filter((i) => /duplicidade|exata|Manual ×/.test(i.type)).length)],
      ['Justificadas ou resolvidas', String(issues.length - open.length)],
      ['Baixas pela folha', String(booked.length)],
    ];
    add(
      'Ocorrências',
      ['Situação', 'Verificação', 'Data', 'Contraparte', 'Valor (R$)', 'Item', 'Evidência', 'Justificativa'],
      issues.map((i) => [i.status, i.type, date(i.day), i.name, net(i.value), i.item, i.detail, i.note]),
      'Indícios para revisão. Um lançamento pode ter mais de um alerta. Valores não são somados nem excluídos.',
      issues.map((i) => i.key),
    );
    const grouped = new Map<string, number>();
    for (const issue of open) grouped.set(issue.type, (grouped.get(issue.type) || 0) + 1);
    add(
      'Pendências por tipo',
      ['Verificação', 'Ocorrências abertas'],
      [...grouped].sort((a, b) => b[1] - a[1]),
      'A mesma movimentação pode exigir mais de uma conferência.',
    );
    add(
      'Folha e conciliação',
      ['Baixa', 'Funcionário', 'Documento', 'Origem', 'Item', 'Líquido (R$)'],
      dates
        .filter(
          (e) =>
            e.description?.startsWith('Baixa gerencial pela planilha') ||
            /conciliado com folha/i.test(sourceById.get(e.id)?.descricao_controladoria || ''),
        )
        .map((e) => [
          date(e.date),
          e.supplierOrClient,
          e.documentNumber,
          origin(e) === 'Folha' ? 'Folha paga' : 'Sienge conciliado',
          e.costCategory || '',
          e.amount,
        ]),
      'Pagamentos já contabilizados. A data de referência da folha pode diferir da data bancária.',
    );
    add(
      'Integridade',
      ['Comparação', 'Painel (R$)', 'Soma das linhas (R$)', 'Diferença (R$)'],
      all
        ? [
            ['Recebimentos', dashboard.revenue, net(income), net(cents(dashboard.revenue) - income)],
            ['Desembolsos', dashboard.spend, net(spend), net(cents(dashboard.spend) - spend)],
            [
              'Orçamento',
              dashboard.budget,
              net(report.totalBudgetCents),
              net(budget - report.totalBudgetCents),
            ],
          ]
        : [],
      'Conferência do histórico completo da obra. A exportação utiliza as mesmas linhas da tela.',
    );
    add(
      'Histórico de conferências',
      ['Data', 'Autor', 'Ocorrência', 'Situação', 'Justificativa'],
      events
        .filter((e) => e.kind === 'audit' && (all || issues.some((i) => i.key === e.subject)))
        .map((e) => [date(e.created_at), e.author || '', e.subject, e.payload.status, e.payload.note]),
    );
  }
  if (area === 'controllership' || area === 'cost' || area === 'performance') {
    const over = report.overrunCents,
      free = report.unbudgetedCents;
    if (area === 'controllership') {
      cards = [
        figures('Recebimentos', income),
        figures('Desembolsos', spend),
        figures(all ? 'Resultado financeiro' : 'Fluxo do recorte', outcome),
        ['Margem', partial ? '—' : pct(outcome, income)],
      ];
      const forecast = all ? projection([view], plans) : null;
      add(
        'Posição financeira',
        ['Indicador', 'Valor (R$)'],
        [
          ...(measuredOnly
            ? []
            : [
                ['Verba (orçamento)', net(budget)],
                ['Saldo da verba após desembolsos selecionados', net(budget - spend)],
                ['Acima da verba', net(over)],
                ['Sem orçamento', net(free)],
              ]),
          ['A receber', net(t.receivable)],
          ['A pagar', net(t.payable)],
          ['Resultado projetado', forecast?.result ?? 'Sem projeção neste recorte'],
        ],
        'A verba é integral. A projeção é opcional e só aparece no histórico completo.',
      );
    } else if (area === 'cost')
      cards = measuredOnly
        ? [
            figures('Desembolsos', spend),
            figures('Recebimentos de clientes', sum(rec)),
            figures('A receber', t.receivable),
            ['Itens com desembolso', String(balances.filter((b) => b.spentCents > 0).length)],
          ]
        : [
            figures('Desembolsos', spend),
            figures('Acima da verba', over),
            figures('Sem orçamento', free),
            ['Itens a investigar', String(priorities.length)],
          ];
    else {
      const open = actions.filter((e) => e.payload.status !== 'Concluída');
      const total = (k: 'estimate' | 'realized', evidence = false) =>
        actions.reduce((s, e) => s + (evidence && !e.payload.evidence ? 0 : cents(e.payload[k])), 0);
      cards = [
        ['Ações abertas', String(open.length)],
        ['Em atraso', String(open.filter((e) => e.payload.due && e.payload.due < f.ref).length)],
        figures('Economia estimada', total('estimate')),
        figures('Com evidência informada', total('realized', true)),
      ];
      add(
        'Plano de ação',
        [
          'Situação',
          'Responsável',
          'Prazo',
          'Item',
          'Ação',
          'Estimada (R$)',
          'Declarada (R$)',
          'Evidência',
          'Lição aprendida',
        ],
        actions.map(({ payload: p }) => [
          p.status,
          p.owner || '',
          date(p.due),
          p.item || 'Geral',
          p.title || '',
          p.estimate || 0,
          p.realized || 0,
          p.evidence || 'Sem evidência',
          p.note,
        ]),
        'O período filtra os prazos. Economias declaradas não alteram o caixa.',
        actions.map((e) => e.subject),
      );
      add(
        'Histórico das ações',
        ['Registro', 'Responsável', 'Ação', 'Revisão', 'Situação', 'Lição'],
        events
          .filter((e) => e.kind === 'action' && (all || actions.some((a) => a.subject === e.subject)))
          .map((e) => [
            date(e.created_at),
            e.payload.owner || '',
            e.payload.title || '',
            e.revision,
            e.payload.status,
            e.payload.note,
          ]),
      );
    }
    if (priorities.length)
      info.push(
        priorities[0].category +
          ' · ' +
          money(priorities[0].exposureCents) +
          (priorities[0].budgetCents ? ' acima da verba.' : ' sem verba.') +
          ' ' +
          suggestedInvestigation(priorities[0].category, priorities[0].risk),
      );
    if (measuredOnly)
      add(
        'Desembolsos por item',
        ['Item do orçamento', 'Desembolso (R$)', 'Participação', 'Movimentos', 'Maior contraparte'],
        balances
          .filter((b) => b.entries.length)
          .map((b) => [
            b.category,
            net(b.spentCents),
            pct(b.spentCents, spend),
            b.entries.length,
            b.counterparts[0]?.name || '—',
          ]),
      );
    if (!measuredOnly)
      add(
        'Prioridades',
        ['Item do orçamento', 'Verba (R$)', 'Desembolso (R$)', 'Impacto (R$)', 'Verificar'],
        priorities.map((b) => [
          b.category,
          net(b.budgetCents),
          net(b.spentCents),
          net(b.exposureCents),
          suggestedInvestigation(b.category, b.risk),
        ]),
        'Valores sem verba identificam desembolsos sem referência de orçamento. Não representam economia garantida.',
      );
    if (!measuredOnly)
      add(
        'Orçamento por item',
        [
          'Item do orçamento',
          'Verba (R$)',
          'Desembolso (R$)',
          'Saldo (R$)',
          'Uso',
          'Movimentos',
          'Maior contraparte',
        ],
        balances.map((b) => [
          b.category,
          net(b.budgetCents),
          net(b.spentCents),
          net(b.budgetCents - b.spentCents),
          pct(b.spentCents, b.budgetCents),
          b.entries.length,
          b.counterparts[0]?.name || '—',
        ]),
      );
    if (all && works.length)
      add(
        'Comparativo de obras',
        ['Obra', 'Modalidade', 'Recebimentos (R$)', 'Desembolsos (R$)', 'Resultado (R$)', 'Margem'],
        works.map((o) => {
          const k = computePortfolioKpiMetrics([o]);
          return [
            o.code,
            modeName(o),
            k.receitaRecebida,
            k.custoPago,
            k.caixaReal,
            pct(k.caixaReal, k.receitaRecebida),
          ];
        }),
        'Todas as obras do ano de cadastro selecionado. Compare contratos de modalidade semelhante.',
      );
    if (!partial) {
      if (area === 'controllership')
        add(
          'Medições e recebimentos',
          [
            'Emissão ou competência',
            'NF',
            'Vencimento',
            'Líquido previsto (R$)',
            'Recebido (R$)',
            'Em aberto (R$)',
            'Situação',
          ],
          (view.reportingMeasurements || [])
            .filter((e) => inside(e.date, f))
            .map((e) => [
              date(e.date),
              e.documentNumber,
              date(e.receivableDate || e.dueDate),
              e.expectedNetAmount ?? e.amount,
              e.receivedAmount ?? 0,
              e.receivableAmount ?? 0,
              e.status,
            ]),
          'Seleção por emissão ou competência. Recebimentos de caixa seguem a baixa.',
        );
      const hh = current(plans).filter(
        (p) => p.obra_id === view.id && p.dados.kind === 'hh' && inside(p.mes, f),
      );
      if (hh.length)
        add(
          'Recebimento por HH',
          [
            'Mês de produção',
            'Componente',
            'HH medidas',
            'HH executadas',
            'Recebido (R$)',
            'Por HH medida (R$)',
            'Por HH executada (R$)',
          ],
          hh.map((r) => {
            const keys = (r.dados.documents || '').split(',').map(doc).filter(valid);
            const linked =
              keys.length > 0 &&
              keys.every(
                (k) =>
                  paidByInvoice.has(k) &&
                  current(plans).filter(
                    (x) => x.obra_id === view.id && x.dados.documents?.split(',').map(doc).includes(k),
                  ).length === 1,
              );
            const amount = linked ? net(sum(keys.flatMap((k) => paidByInvoice.get(k) || []))) : null;
            return [
              date(r.mes),
              r.componente,
              r.dados.measured ?? '—',
              r.dados.executed ?? '—',
              amount ?? 'Verificar vínculo',
              amount !== null && r.dados.measured ? amount / r.dados.measured : '—',
              amount !== null && r.dados.executed ? amount / r.dados.executed : '—',
            ];
          }),
          'Somente créditos de clientes com NF vinculada a um único componente. Exclui adiantamentos.',
        );
      if (hh.length || view.modality === 'hh')
        add(
          'Produção por HH',
          [
            'Competência',
            'Componente',
            'Executadas',
            'Medidas',
            'Custo por HH (R$)',
            'Líquido medido por HH (R$)',
            'Margem por HH (R$)',
          ],
          hh.map((r) => {
            const p = production(view, r);
            return [
              date(r.mes),
              r.componente,
              r.dados.executed ?? '—',
              r.dados.measured ?? '—',
              p.unitCost ?? '—',
              p.avg ?? '—',
              p.margin ?? '—',
            ];
          }),
          'Exige horas e custos alocados. Valores medidos não representam recebimentos.',
        );
    }
  }

  if (area === 'treasury' || area === 'audit') {
    if (area === 'treasury') {
      const calendar = new Map<string, number[]>();
      for (const e of t.pending) {
        const key = e.date || 'Sem data',
          line = calendar.get(key) ?? [0, 0];
        line[e.type === 'receita' ? 0 : 1] += e.open;
        calendar.set(key, line);
      }
      let balance = 0,
        minimum = 0;
      const rows = [...calendar]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([day, [incoming, out]]) => {
          balance += incoming - out;
          minimum = Math.min(minimum, balance);
          return [date(day), net(incoming), net(out), net(incoming - out), net(balance)];
        });
      cards = [
        figures('A receber', t.receivable),
        figures('A pagar', t.payable),
        figures('Capital necessário¹', -minimum),
        figures('Fluxo realizado', income - spend),
      ];
      info.push(
        '¹ Maior déficit acumulado da agenda em aberto, com saldo inicial zero. Vencidos usam a data prevista. Não indica saldo bancário.',
      );
      const ranges = [-1, 7, 15, 30, 60, 90, Infinity],
        labels = [
          'Vencidos',
          'Hoje a 7 dias',
          '8 a 15 dias',
          '16 a 30 dias',
          '31 a 60 dias',
          '61 a 90 dias',
          'Após 90 dias ou sem data',
        ];
      add(
        'Vencimentos',
        ['Faixa', 'A receber (R$)', 'A pagar (R$)', 'Fluxo previsto (R$)'],
        ranges.map((end, i) => {
          const lines = t.pending.filter((e) => {
            const d = (Date.parse(e.date) - Date.parse(f.ref)) / 86400000;
            return Number.isFinite(d) ? d > (ranges[i - 1] ?? -Infinity) && d <= end : end === Infinity;
          });
          const v = lines.reduce((a, e) => a + (e.type === 'receita' ? e.open : 0), 0),
            o = lines.reduce((a, e) => a + (e.type === 'receita' ? 0 : e.open), 0);
          return [labels[i], net(v), net(o), net(v - o)];
        }),
        'Referência ' + date(f.ref) + '. Sem vencimento específico, usa-se a data registrada.',
      );
      add('Calendário', ['Data', 'A receber (R$)', 'A pagar (R$)', 'Líquido (R$)', 'Acumulado (R$)'], rows);
      add(
        'Compromissos',
        ['Vencimento', 'Tipo', 'Contraparte', 'Documento', 'Descrição', 'Aberto (R$)'],
        t.pending
          .sort((a, b) => a.date.localeCompare(b.date))
          .map((e) => [
            date(e.date),
            kind(e),
            e.supplierOrClient,
            e.documentNumber,
            e.description,
            net(e.open),
          ]),
      );
      add(
        'Fluxo realizado',
        ['Mês', 'Recebimentos (R$)', 'Desembolsos (R$)', 'Fluxo (R$)'],
        t.flows.map((m) => [m.month, net(m.inflow), net(m.outflow), net(m.inflow - m.outflow)]),
      );
    }
    if (!partial) {
      const fees = view.lancamentos.filter(
        (e) =>
          e.status === 'Pago' &&
          e.type === 'custo_realizado' &&
          !repaymentEntry(e) &&
          (!f.to || e.date <= f.to) &&
          /juros|tarifa|encargo bancario/.test(norm(e.description + ' ' + e.costCategory)),
      );
      add(
        'Antecipações',
        [
          'NF',
          'Início',
          'Adiantado (R$)',
          'Cliente (R$)',
          'Devolvido (R$)',
          'Reservado (R$)',
          'Em aberto (R$)',
          'Encargos indicativos (R$)',
        ],
        reserve.details.map((b) => [
          b.nf,
          date(b.date),
          net(b.principal),
          net(b.customer),
          net(b.returned),
          net(b.reserved),
          net(b.remaining),
          net(sum(fees.filter((e) => doc(e.documentNumber) === doc(b.nf) && e.date >= b.date))) ||
            'Verificar',
        ]),
        'Posição acumulada até o fim do recorte, inclusive saldos anteriores. Encargos pelo documento e descrição, já no caixa. Conferir vínculo com o banco.',
      );
      const nfs = new Set(reserve.details.map((x) => x.nf));
      add(
        'Histórico bancário',
        ['Data', 'NF', 'Evento', 'Contraparte', 'Valor (R$)'],
        dates
          .filter(
            (e) =>
              advanceEntry(e) ||
              repaymentEntry(e) ||
              (nfs.has(invoiceNumber(e.documentNumber || '')) && (e.type === 'receita' || fees.includes(e))),
          )
          .map((e) => [
            date(e.date),
            e.documentNumber,
            advanceEntry(e)
              ? 'Adiantamento'
              : repaymentEntry(e)
                ? 'Devolução'
                : e.type === 'receita'
                  ? 'Cliente'
                  : 'Possível encargo',
            e.supplierOrClient,
            e.amount,
          ]),
      );
    }
  }
  if (area === 'suppliers' || area === 'cost') {
    const list = supplierMetrics(entries, false),
      total = list.reduce((n, r) => n + r.cents, 0);
    if (area === 'suppliers')
      cards = [
        ['Fornecedores', String(list.length)],
        figures('Desembolso líquido', total),
        figures(
          'Estornos',
          list.reduce((n, r) => n + r.reversals, 0),
        ),
        [
          '5 maiores',
          pct(
            list.slice(0, 5).reduce((n, r) => n + r.cents, 0),
            total,
          ),
        ],
      ];
    add(
      'Fornecedores',
      [
        'Fornecedor',
        'Pagamentos',
        'Bruto (R$)',
        'Estornos (R$)',
        'Líquido (R$)',
        'Participação',
        'Última baixa',
      ],
      list.map((s) => [
        s.name,
        s.positiveCount,
        net(s.gross),
        net(s.reversals),
        net(s.cents),
        pct(s.cents, total),
        date(
          s.entries
            .map((e) => e.date)
            .sort()
            .at(-1),
        ),
      ]),
      'Exclui folha, tributos e encargos. A base de participação é o desembolso líquido dos fornecedores identificados.',
    );
    if (area === 'suppliers') {
      const bySupplier = list.flatMap((s) => {
        const byMonth = new Map<string, Entry[]>();
        for (const e of s.entries) {
          const month = e.date.slice(0, 7);
          byMonth.set(month, [...(byMonth.get(month) ?? []), e]);
        }
        return [...byMonth]
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([m, es]) => [
            s.name,
            m,
            es.length,
            net(sum(es.filter((e) => origin(e) === 'Importação'))),
            net(sum(es.filter((e) => origin(e) !== 'Importação'))),
            net(sum(es)),
          ]);
      });
      add(
        'Histórico mensal',
        ['Fornecedor', 'Mês', 'Movimentos', 'Importações (R$)', 'Manuais (R$)', 'Líquido (R$)'],
        bySupplier,
      );
      add(
        'Pagamentos pendentes',
        ['Fornecedor', 'Documento', 'Vencimento', 'Item', 'Aberto (R$)'],
        t.pending
          .filter((e) => e.type === 'custo_realizado' && supplierMetrics([e], false).length)
          .map((e) => [
            e.supplierOrClient,
            e.documentNumber,
            date(e.date),
            e.costCategory || '',
            net(e.open),
          ]),
      );
    }
    const buy = buildPurchaseIntelligence(entries, filtered, view.costCenters);
    if (works.length > 1 && f.center === ALL_CENTERS) {
      const compare = works.flatMap((o) =>
        o.lancamentos
          .filter(
            (e) =>
              matches(e) && inside(e.date, f) && e.status === 'Pago' && !e.id.startsWith('imported-cash:'),
          )
          .map((e) => ({ ...e, id: o.code + '|' + e.id })),
      );
      const comparable = buildPurchaseIntelligence(
        compare,
        [],
        works.flatMap((o) => o.costCenters),
      );
      add(
        'Preços entre obras',
        ['Obra', 'Item', 'Unidade', 'Fornecedor', 'Data', 'Quantidade', 'Preço unitário (R$)'],
        comparable.units.flatMap((g) =>
          g.suppliers.flatMap((s) =>
            s.movements.map((m) => [
              m.id.split('|')[0],
              g.item,
              g.unit,
              s.name,
              date(m.date),
              m.quantity ?? '—',
              m.unitCents != null ? net(m.unitCents) : '—',
            ]),
          ),
        ),
        'Apenas pagamentos com quantidade e preço verificáveis. Confirme condições equivalentes.',
      );
    }
    add(
      'Comparação de preços',
      [
        'Item',
        'Unidade',
        'Fornecedor',
        'Quantidade',
        'Preço unitário (R$)',
        'Menor preço (R$)',
        'Diferença unitária (R$)',
      ],
      buy.units.flatMap((u) =>
        u.suppliers.map((x) => [
          u.item,
          u.unit,
          x.name,
          x.quantity,
          net(x.unitCents),
          net(u.low.unitCents),
          net(x.unitCents - u.low.unitCents),
        ]),
      ),
      'Somente unidades e quantidades documentadas. Confira escopo, frete e prazo antes de negociar.',
    );
    add(
      'Negociação',
      ['Item', 'Unidade', 'Menor valor (R$)', 'Maior valor (R$)', 'Diferença potencial (R$)'],
      buy.units.map((u) => [
        u.item,
        u.unit,
        net(u.low.unitCents),
        net(u.high.unitCents),
        net(u.scenarioCents),
      ]),
      'Simulação pelo menor preço unitário comparável. Não altera o resultado financeiro.',
    );
    add(
      'Recorrências',
      ['Fornecedor', 'Item', 'Meses', 'Primeiro', 'Último', 'Total (R$)', 'Último mês (R$)'],
      buy.recurring.map((r) => [
        r.supplier,
        r.item,
        r.months.length,
        r.months[0].month,
        r.months.at(-1)!.month,
        net(r.totalCents),
        net(r.lastCents),
      ]),
      'Recorrência observada nas baixas. O prazo contratado precisa de confirmação.',
    );
    if (f.party && f.center === ALL_CENTERS)
      add(
        'Fornecedor por obra',
        ['Obra', 'Fornecedor', 'Pagamentos', 'Estornos (R$)', 'Líquido (R$)'],
        works.flatMap((o) =>
          supplierMetrics(
            o.lancamentos.filter((e) => matches(e) && inside(e.date, f) && e.status === 'Pago'),
            false,
          ).map((s) => [o.code, s.name, s.positiveCount, net(s.reversals), net(s.cents)]),
        ),
        'Obras do ano selecionado com o mesmo fornecedor.',
      );
    if (area === 'cost') {
      const delta: Cell[][] = [];
      for (const b of balances) {
        const months = b.months.slice().sort((a, b) => a.month.localeCompare(b.month));
        for (let i = 1; i < months.length; i++) {
          const m = months[i],
            prev = months[i - 1];
          delta.push([
            b.category,
            prev.month,
            m.month,
            net(prev.cents),
            net(m.cents),
            net(m.cents - prev.cents),
            pct(m.cents - prev.cents, prev.cents),
          ]);
        }
      }
      add(
        'Variações de custo',
        [
          'Item',
          'Mês anterior com baixa',
          'Mês',
          'Anterior (R$)',
          'Atual (R$)',
          'Variação (R$)',
          'Variação %',
        ],
        delta.sort((a, b) => Number(b[5]) - Number(a[5])),
        'A diferença de desembolso pode decorrer de preço, volume ou prazo. Confira a composição antes de concluir.',
      );
    }
    add(
      'Custo mensal',
      ['Item', 'Mês', 'Desembolsos (R$)'],
      balances.flatMap((b) => b.months.map((m) => [b.category, m.month, net(m.cents)])),
    );
    add(
      'Curva ABC',
      ['Item', 'Valor (R$)', 'Participação', 'Acumulado', 'Classe'],
      (() => {
        const sorted = balances.filter((b) => b.spentCents > 0).sort((a, b) => b.spentCents - a.spentCents);
        const base = sorted.reduce((s, b) => s + b.spentCents, 0);
        let acc = 0;
        return sorted.map((b) => {
          const rank = acc / base;
          acc += b.spentCents;
          return [
            b.category,
            net(b.spentCents),
            pct(b.spentCents, base),
            pct(acc, base),
            rank < 0.8 ? 'A' : rank < 0.95 ? 'B' : 'C',
          ];
        });
      })(),
      'Itens positivos. A até atingir 80%, B até atingir 95%, C demais.',
    );
  }
  if ((area === 'audit' || area === 'cost') && staff?.length && f.center === ALL_CENTERS && !f.party) {
    const months = new Map<string, Set<string>>();
    for (const w of staff) {
      const month = w.competencia.slice(0, 7);
      const people = months.get(month) ?? new Set<string>();
      people.add(norm(w.funcionario));
      months.set(month, people);
    }
    const workerRows = staff.filter((w) => inside(w.competencia, f) && (!f.item || w.natureza === f.item));
    add(
      'Folha por funcionário',
      ['Competência', 'Funcionário', 'Item', 'Líquido (R$)'],
      workerRows.map((w) => [date(w.competencia), w.funcionario, w.natureza, Number(w.valor)]),
      'Referência por competência. Valores já incluídos nas baixas não entram novamente no desembolso.',
    );
    if (area === 'cost') {
      const lines: Cell[][] = [];
      for (const [m, people] of months) {
        if (!inside(m + '-01', f) || !people.size) continue;
        const payments = costs.filter((e) => e.date.startsWith(m));
        const avg = (pattern: RegExp) =>
          sum(payments.filter((e) => pattern.test(norm(e.costCategory)))) / 100 / people.size;
        lines.push([
          m,
          people.size,
          avg(/mao de obra direta/),
          avg(/mao de obra indireta/),
          avg(/hospedagem|alojamento/),
          avg(/alimentacao|refeicao/),
        ]);
      }
      add(
        'Custo por pessoa',
        [
          'Mês',
          'Pessoas na folha',
          'MOD por pessoa (R$)',
          'MOI por pessoa (R$)',
          'Hospedagem por pessoa (R$)',
          'Alimentação por pessoa (R$)',
        ],
        lines,
        'Desembolsos do recorte divididos pelos nomes distintos da folha do mês. Média da equipe, sem atribuição individual ou estimativa de diárias.',
      );
    }
    if (area === 'audit' && all) {
      const cats = [...new Set(staff.map((w) => w.natureza))];
      add(
        'Conciliação da folha',
        ['Item', 'Folha (R$)', 'Pago conciliado (R$)', 'Baixas da folha (R$)', 'Diferença (R$)'],
        cats.map((c) => {
          const expected = staff.filter((w) => w.natureza === c).reduce((s, w) => s + cents(w.valor), 0);
          const matched = sum(
            costs.filter(
              (e) =>
                e.costCategory === c &&
                /conciliado com folha/i.test(sourceById.get(e.id)?.descricao_controladoria || ''),
            ),
          );
          const manual = sum(booked.filter((e) => e.costCategory === c));
          return [c, net(expected), net(matched), net(manual), net(expected - matched - manual)];
        }),
        'Inclui rescisões líquidas conciliadas. Não soma férias ou encargos novamente.',
      );
    }
  }
  const detail =
    area === 'suppliers'
      ? supplierMetrics(entries, false).flatMap((s) => s.entries)
      : area === 'cost'
        ? dates.filter((e) => e.type === 'custo_realizado')
        : dates;
  add(
    'Lançamentos',
    ['Data', 'Tipo', 'Item', 'Contraparte', 'Documento', 'Descrição', 'Origem', 'Valor (R$)'],
    detail.map((e) => [
      date(e.date),
      kind(e),
      e.costCategory || '—',
      e.supplierOrClient,
      e.documentNumber,
      e.description,
      origin(e),
      e.amount,
    ]),
  );
  if (area === 'treasury' || area === 'controllership') {
    const months = new Map<string, number[]>();
    for (const e of entries) {
      const m = e.date.slice(0, 7),
        v = months.get(m) ?? [0, 0, 0, 0];
      v[advanceEntry(e) ? 1 : repaymentEntry(e) ? 3 : e.type === 'receita' ? 0 : 2] += cents(e.amount);
      months.set(m, v);
    }
    let running = 0;
    add(
      'Caixa acumulado',
      [
        'Mês',
        'Clientes (R$)',
        'Adiantamentos (R$)',
        'Outros desembolsos (R$)',
        'Banco (R$)',
        'Fluxo (R$)',
        'Acumulado (R$)',
      ],
      [...months]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([m, [clients, adv, cost, repay]]) => {
          const flow = clients + adv - cost - repay;
          running += flow;
          return [m, ...[clients, adv, cost, repay, flow, running].map(net)];
        }),
      'Caixa dos lançamentos do período, com devolução de adiantamentos ao banco em coluna própria. Não inclui saldo anterior.',
    );
  }
  const scope = [
    view.code,
    view.modality ? modeName(view) : view.contractMode === 'fixed' ? 'Valor global' : modeName(view),
    'Cadastro ' + (view.registrationYear || view.startDate.slice(0, 4)),
    f.from || f.to ? date(f.from) + ' a ' + date(f.to) : 'Histórico completo',
    f.center === ALL_CENTERS
      ? 'Todos os centros'
      : view.costCenters.find((c) => c.id === f.center)?.name || 'Sem centro',
    f.item,
    f.party,
  ]
    .filter(Boolean)
    .join(' · ');
  if (!partial && ['controllership', 'performance'].includes(area)) {
    add(
      'Encerramento e lições',
      ['Indicador', 'Valor'],
      [
        ['Situação', view.status],
        ['Recebimentos', money(income)],
        ['Desembolsos', money(spend)],
        ['Resultado financeiro', money(outcome)],
        ['Margem', pct(outcome, income)],
        [
          'Maior desembolso',
          balances.slice().sort((a, b) => b.spentCents - a.spentCents)[0]?.category || '—',
        ],
        ...actions.filter((e) => e.payload.note).map((e) => [e.payload.title || 'Ação', e.payload.note]),
      ],
      all
        ? 'Histórico da obra. Saldo de verba não é economia comprovada.'
        : 'Resultado do período selecionado.',
    );
  }
  if (area === 'audit' && booked.length)
    info.push(
      booked.length +
        ' baixas pela folha · ' +
        money(sum(booked)) +
        ' já incluídos no caixa. Conferir por competência. Não somar novamente.',
    );
  if (partial)
    info.push(
      'Recorte parcial. O resultado consolidado, projeções e posição bancária exigem todos os centros e itens.',
    );
  return { title: areas[area], scope, cards, sheets, info, balances, actions, entries, filtered, report };
}
export type Analysis = ReturnType<typeof analyze>;
