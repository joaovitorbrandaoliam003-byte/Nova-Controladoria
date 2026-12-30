import { focus } from './strategyFocus';
import type { jsPDF } from 'jspdf';
import type { Analysis, Cell } from './strategyAnalysis';
import { formatCurrency as brl } from './finance';

type Bar = { name: string; value: number; label: string; hint: string; warning?: boolean };
type Brief = { heading: string; bars: Bar[]; title: string; action: string; detail: string; note: string };
const money = (v: number) => brl(v).replace(/\u00a0/g, ' ');
const sum = (rows: Cell[][], index: number) =>
  rows.reduce((a, r) => a + Math.round(Number(r[index]) * 100), 0) / 100;
const asDate = (s: Cell) => String(s).split('/').reverse().join('-');
const absSort = (a: Bar, b: Bar) => Math.abs(b.value) - Math.abs(a.value);
export function moduleBrief(data: Analysis): Brief {
  const rows = (title: string) => data.sheets.find((t) => t.title === title)?.rows ?? [];
  const priorities = rows('Prioridades');
  const measured = data.sheets.some((s) => s.title === 'Desembolsos por item');
  const costs = data.balances.filter((b) => b.spentCents > 0).sort((a, b) => b.spentCents - a.spentCents);
  const spending = costs.map((b) => ({
    name: b.category,
    value: b.spentCents,
    label: money(b.spentCents / 100),
    hint: measured
      ? b.entries.length + ' movimentos'
      : b.budgetCents
        ? 'Verba (orçamento) ' + money(b.budgetCents / 100)
        : 'Sem verba cadastrada',
    warning: !measured && b.exposureCents > 0,
  }));
  const exposure = priorities.map((r) => ({
    name: String(r[0]),
    value: Number(r[3]),
    label: money(Number(r[3])),
    hint: r[1] ? 'Verba ' + money(+r[1]) + '   /   Desembolso ' + money(+r[2]) : 'Desembolso sem verba',
    warning: true,
  }));
  const lead = priorities[0];
  const common: Brief = {
    heading: 'Maiores desembolsos',
    bars: spending,
    title: lead
      ? String(lead[0]) + ' · ' + money(Number(lead[3])) + (lead[1] ? ' acima da verba' : ' sem orçamento')
      : spending[0]
        ? spending[0].name + ' lidera os desembolsos'
        : 'Nenhum desembolso no recorte',
    action: lead
      ? String(lead[4])
      : measured
        ? 'Compare as medições com o que entrou em caixa. Confira as horas executadas e faturadas antes de avaliar o custo por HH.'
        : 'Confira os maiores pagamentos e valide os compromissos em aberto.',
    detail: lead
      ? priorities.length + ' itens a conferir · ' + money(sum(priorities, 3)) + ' de impacto combinado.'
      : measured
        ? 'Análise por medição, sem orçamento global cadastrado.'
        : 'Nenhum excesso ou desembolso sem verba no recorte.',
    note: 'Barras em escala comum. Os valores à direita representam desembolsos.',
  };
  switch (data.title) {
    case 'Controladoria': {
      const position = rows('Posição financeira');
      const ref = position
        .filter((r) => ['Verba (orçamento)', 'A receber', 'A pagar'].includes(String(r[0])))
        .map((r) => r[0] + ' ' + money(+r[1]))
        .join('   ·   ');
      if (lead) return { ...common, bars: exposure, heading: 'Maiores desvios por item', note: ref };
      return { ...common, note: ref };
    }
    case 'Inteligência de Custos': {
      const n = spending.slice(0, 5).reduce((v, x) => v + x.value, 0);
      const total = costs.reduce((v, x) => v + x.spentCents, 0);
      return {
        ...common,
        note: total
          ? 'Os ' +
            Math.min(5, spending.length) +
            ' maiores itens representam ' +
            ((n * 100) / total).toFixed(1).replace('.', ',') +
            '% dos desembolsos positivos.'
          : 'Sem valores positivos.',
      };
    }
    case 'Auditoria Financeira': {
      const active = rows('Ocorrências').filter((r) => !['Resolvida', 'Justificada'].includes(String(r[0])));
      const top = active[0];
      const bars = rows('Pendências por tipo').map((r) => ({
        name: String(r[0]),
        value: +r[1],
        label: String(r[1]),
        hint: 'Ocorrências em aberto',
        warning: true,
      }));
      return {
        heading: 'Pendências por tipo',
        bars,
        title: top ? 'Maior valor a conferir · ' + money(+top[4]) : 'Nenhuma pendência aberta',
        detail: top
          ? [top[1], top[3], top[2]].join(' · ')
          : 'Todas as verificações deste recorte foram concluídas.',
        action: top
          ? 'Confira o documento e a baixa em Ocorrências. Registre a justificativa antes de encerrar a revisão.'
          : 'Consulte o histórico de conferências para acompanhar as decisões.',
        note: 'Um lançamento pode gerar mais de um alerta. Coincidências não confirmam duplicidade.',
      };
    }
    case 'Tesouraria': {
      const due = rows('Compromissos'),
        overdue = rows('Vencimentos')[0];
      const bank = rows('Antecipações').filter((r) => +r[6] > 0);
      const recent = rows('Fluxo realizado').slice(-5);
      const bars = due.length
        ? due.map((r) => ({
            name: String(r[3] || r[2] || r[4]),
            value: +r[5],
            label: money(+r[5]),
            hint: r[0] + ' · ' + r[1],
            warning: r[1] === 'Desembolso',
          }))
        : recent.map((r) => ({
            name: String(r[0]).split('-').reverse().join('/'),
            value: +r[3],
            label: money(+r[3]),
            hint: 'Recebimentos ' + money(+r[1]) + ' · Desembolsos ' + money(+r[2]),
            warning: +r[3] < 0,
          }));
      const late = overdue && (+overdue[1] || +overdue[2]);
      return {
        heading: due.length ? 'Compromissos por vencimento' : 'Fluxo dos últimos meses com baixa',
        bars,
        title: late
          ? 'Vencidos · receber ' + money(+overdue[1]) + ' / pagar ' + money(+overdue[2])
          : due.length
            ? 'Primeiro vencimento · ' + due[0][0]
            : 'Sem compromissos em aberto',
        detail: bank.length
          ? 'Adiantamentos em aberto · ' +
            money(sum(bank, 6)) +
            '   /   NF ' +
            bank.map((r) => r[0]).join(', ')
          : 'Sem saldo de adiantamento identificado neste recorte.',
        action: bank.length
          ? 'Confira o crédito do cliente e a devolução ao banco antes de liberar o saldo.'
          : due.length
            ? 'Confirme as datas de recebimento e priorize os pagamentos com vencimento mais próximo.'
            : 'Concilie o fluxo realizado com o extrato da obra.',
        note: 'Capital necessário considera o maior déficit da agenda a partir de saldo zero. Não é saldo bancário.',
      };
    }
    case 'Gestão de Fornecedores': {
      const bars = rows('Fornecedores').map((r) => ({
        name: String(r[0]),
        value: +r[4],
        label: money(+r[4]),
        hint: r[1] + ' pagamentos · ' + r[5] + ' do líquido',
        warning: +r[4] < 0,
      }));
      const prices = rows('Negociação')
        .slice()
        .sort((a, b) => +b[4] - +a[4]);
      return {
        heading: 'Desembolso líquido por fornecedor',
        bars,
        title: bars[0] ? bars[0].name + ' · ' + bars[0].label : 'Sem fornecedor com pagamento identificado',
        detail: prices.length
          ? 'Maior diferença potencial · ' + prices[0][0] + ' · ' + money(+prices[0][4])
          : 'Sem preços unitários comparáveis suficientes para estimar economia.',
        action:
          'Confira quantidade, unidade, prazo e frete antes de negociar com os fornecedores de maior participação.',
        note: 'Os valores já descontam estornos. O ranking exclui folha, tributos e encargos.',
      };
    }
    case 'Desempenho e Melhorias': {
      const tasks = rows('Plano de ação')
        .filter((r) => r[0] !== 'Concluída')
        .sort((a, b) => asDate(a[2]).localeCompare(asDate(b[2])));
      const first = tasks[0];
      if (!first)
        return {
          ...common,
          heading: lead ? 'Desvios para o plano de ação' : common.heading,
          bars: lead ? exposure : spending,
          action: spending.length
            ? 'Defina um responsável e um prazo para analisar ' +
              (lead?.[0] || spending[0].name) +
              '. Registre a conclusão para a próxima obra.'
            : 'Registre as lições aprendidas no encerramento.',
          note: 'Não há ações abertas. O desvio orçamentário não equivale a economia comprovada.',
        };
      return {
        heading: 'Ações por prazo · economia estimada',
        bars: tasks.map((r) => ({
          name: String(r[4]),
          hint: r[2] + ' · ' + r[1] + ' · ' + r[0],
          value: +r[5],
          label: money(+r[5]),
        })),
        title: 'Primeiro prazo · ' + first[2] + ' · ' + first[1],
        detail: String(first[4]),
        action:
          'Confira o andamento com o responsável e anexe a referência do comprovante ao registrar a economia.',
        note: 'As economias registradas no plano não alteram o resultado financeiro.',
      };
    }
    default:
      return common;
  }
}

export const abcColors = ['#2255C5', '#0B907F', '#93A5BB'];
export const percent = (n: number) => n.toFixed(1).replace('.', ',') + '%';
export function abc(data: Analysis) {
  const rows = data.sheets.find((t) => t.title === 'Curva ABC')?.rows || [];
  const total = sum(rows, 1);
  let cumulative = 0;
  return rows.map((r) => {
    const value = Number(r[1]),
      rank = String(r[4]);
    const share = total ? (100 * value) / total : 0;
    cumulative += share;
    return { name: String(r[0]), value, rank, share, acc: cumulative, color: abcColors['ABC'.indexOf(rank)] };
  });
}
export type DashboardModel = {
  brief: Brief;
  curve: ReturnType<typeof abc>;
  point?: ReturnType<typeof abc>[number];
  question: string;
};
export function drawBrief(pdf: jsPDF, data: Analysis, stamp: string, model?: DashboardModel) {
  const b = model?.brief ?? moduleBrief(data);
  const curve = model?.curve ?? (data.title === 'Inteligência de Custos' ? abc(data) : []);
  const navy = '#102441',
    blue = '#2051BF',
    slate = '#475C74',
    red = '#B4372B';
  const clean = (s: string) =>
    String(s)
      .replace(/→/g, 'até')
      .replace(/[\u00a0\u202f]/g, ' ')
      .replace(/[^\u0020-\u00ff–—]/g, ' ')
      .trim();
  const rect = (x: number, y: number, w: number, h: number, c: string) =>
    pdf.setFillColor(c).roundedRect(x, y, w, h, 1.5, 1.5, 'F');
  function text(
    s: string,
    x: number,
    y: number,
    width: number,
    size: number,
    color = navy,
    bold = false,
    right = false,
    maxLines = 1,
  ) {
    pdf
      .setFont('helvetica', bold ? 'bold' : 'normal')
      .setFontSize(size)
      .setTextColor(color);
    const lines = pdf.splitTextToSize(clean(s), width) as string[];
    const shown = lines.slice(0, maxLines);
    if (lines.length > maxLines) shown[maxLines - 1] = shown[maxLines - 1].slice(0, -3) + '...';
    pdf.text(shown, x, y, { align: right ? 'right' : 'left', lineHeightFactor: 1.18 });
  }
  pdf.setFillColor('#F3F6FA').rect(0, 0, 297, 210, 'F');
  rect(9, 8, 279, 32, '#FFFFFF');
  pdf.setFillColor(blue).rect(10, 8, 277, 1, 'F');
  text('PROJETELE   /   ' + data.title.toUpperCase(), 14, 16, 200, 9, blue, true);
  text(stamp, 283, 16, 70, 8.5, slate, false, true);
  text(model?.question || data.title, 14, 26, 266, 17, navy, true);
  text(data.scope, 14, 33, 266, 9, slate, false, false, 2);
  data.cards.slice(0, 4).forEach(([k, v], i) => {
    const x = 9 + i * 70.75;
    rect(x, 44, 66.75, 23, '#FFFFFF');
    text(k, x + 4, 51, 59, 9, slate);
    text(v, x + 4, 61, 59, 15, navy, true);
  });
  const alert = data.info.find((s) => s.startsWith('Conferir diferença') || s.startsWith('Recorte parcial'));
  const offset = alert ? 8 : 0;
  if (alert) text(alert, 10, 74, 275, 9, red, true);
  const top = 71 + offset;
  rect(9, top, 180, 125 - offset, '#FFFFFF');
  rect(193, top, 95, 125 - offset, '#E8F0FF');
  text('PONTO DE ATENÇÃO', 200, top + 11, 80, 9, blue, true);
  text(b.title, 200, top + 23, 81, 14, navy, true, false, 3);
  text(b.detail, 200, top + 45, 81, 10.5, slate, false, false, 4);
  pdf.setDrawColor('#C5D7F5').line(200, top + 65, 281, top + 65);
  text('PRÓXIMA AÇÃO', 200, top + 75, 80, 9, blue, true);
  text(b.action, 200, top + 84, 81, 10.5, navy, false, false, 6);
  if (curve.length) {
    const point = model?.point || curve[0];
    text('Curva ABC · Desembolsos', 15, top + 10, 165, 14, navy, true);
    abcColors.forEach((color, i) => {
      rect(15 + i * 36, top + 16, 3, 3, color);
      text(
        'Classe ' + 'ABC'[i] + ' · ' + curve.filter((c) => c.rank === 'ABC'[i]).length,
        20 + i * 36,
        top + 18.7,
        31,
        8.5,
        slate,
      );
    });
    pdf
      .setDrawColor(navy)
      .setLineWidth(0.55)
      .line(128, top + 17, 135, top + 17);
    text('% acumulado', 138, top + 18.5, 42, 8.5, slate);
    const dx = 145 / curve.length,
      h = Math.max(10, Math.ceil(Math.max(...curve.map((v) => v.share)) / 10) * 10);
    const x = (i: number) => 27 + (i + 0.5) * dx;
    const height = 52 - offset,
      base = 151;
    const y = (a: number) => base - (a * height) / 100;
    pdf.setLineWidth(0.2);
    for (const n of [0, 50, 100]) {
      pdf.setDrawColor('#DCE4EC').line(27, y(n), 172, y(n));
      text((h * n) / 100 + '%', 25, y(n) + 1, 11, 8, slate, false, true);
      text(n + '%', 174, y(n) + 1, 13, 8, slate);
    }
    curve.forEach((r, i) => {
      const w = Math.min(16.24, dx * 0.76),
        bh = (height * r.share) / h;
      pdf.setFillColor(r.color).rect(x(i) - w / 2, base - bh, w, bh, 'F');
    });
    pdf.setDrawColor(navy).setLineWidth(0.65);
    curve.forEach((r, i) => pdf.line(i ? x(i - 1) : 27, i ? y(curve[i - 1].acc) : base, x(i), y(r.acc)));
    const idx = Math.max(
      0,
      curve.findIndex((r) => r.name === point.name),
    );
    pdf.setFillColor('#FFFFFF').circle(x(idx), y(point.acc), 1.6, 'FD');
    rect(15, 157, 168, 21, '#F0F5FC');
    text(idx + 1 + '. ' + point.name, 19, 165, 106, 10.5, navy, true);
    text(money(point.value), 179, 165, 54, 10.5, navy, true, true);
    text(percent(point.share) + ' do total · ' + percent(point.acc) + ' acumulado', 19, 173, 158, 10, slate);
    text('A até atingir 80% · B até 95% · C restante. Somente itens positivos.', 15, 188, 167, 9, slate);
  } else {
    text(b.heading, 15, top + 10, 167, 13, navy, true);
    const shown = b.bars.slice(0, 5),
      max = Math.max(0, ...shown.map((r) => Math.abs(r.value)));
    if (!shown.length) text('Nenhum registro neste recorte.', 15, top + 25, 156, 11, slate);
    shown.forEach((r, i) => {
      const y = top + 20 + i * (19 - offset / 4),
        c = r.warning ? red : blue;
      text(r.name, 15, y, 117, 10, navy, true);
      text(r.label, 183, y, 50, 10.5, c, true, true);
      text(r.hint, 15, y + 5.3, 168, 9, slate);
      if (max) {
        rect(15, y + 8, 168, 1.8, '#E7ECF4');
        if (r.value) pdf.setFillColor(c).rect(15, y + 8, (Math.abs(r.value) / max) * 168, 1.8, 'F');
      }
    });
    text(b.note, 15, 186, 168, 8.5, slate, false, false, 2);
  }
  text('Gestão Estratégica   /   ' + data.title, 10, 204, 218, 8.5, slate);
  const extra = focus(data);
  const more = extra.panels.length > 0;
  text(more ? '1 / 2' : '1 / 1', 287, 204, 24, 8.5, slate, true, true);
  if (!more) return;
  pdf.addPage('a4', 'landscape');
  pdf.setFillColor('#F3F6FA').rect(0, 0, 297, 210, 'F');
  rect(9, 8, 279, 32, '#FFFFFF');
  pdf.setFillColor(blue).rect(10, 8, 277, 1, 'F');
  text('PROJETELE   /   ' + data.title.toUpperCase(), 14, 16, 200, 9, blue, true);
  text(stamp, 283, 16, 70, 8.5, slate, false, true);
  text(extra.heading, 14, 26, 266, 17, navy, true);
  text(data.scope, 14, 33, 266, 9, slate, false, false, 2);
  const hasSummary = extra.summary.length > 0;
  extra.summary.forEach((s, i) => {
    const width = 282 / extra.summary.length - 3,
      x = 9 + (width + 3) * i;
    rect(x, 44, width, 26, '#FFFFFF');
    rect(x, 44, 2, 26, abcColors['ABC'.indexOf(s.label[7])]);
    text(s.label, x + 6, 50, width - 9, 9, slate, true);
    text(s.value, x + 6, 59, width - 9, 14, navy, true);
    text(s.extra, x + 6, 66, width - 9, 9, slate);
  });
  const start = hasSummary ? 74 : 45;
  extra.panels.forEach((p, i) => {
    const width = 282 / extra.panels.length - 3;
    const x = 9 + i * (width + 3);
    rect(x, start, width, 175 - start, '#FFFFFF');
    text(p.label, x + 6, start + 10, width - 12, 13, navy, true);
    text(p.caption, x + 6, start + 17, width - 12, 9, slate);
    const max = Math.max(...p.items.map((v) => v.size));
    const step = (175 - start - 21) / Math.max(3, p.items.length);
    p.items.forEach((r, j) => {
      const y = start + 25 + step * j,
        c = r.alert ? red : p.label === 'Maiores quedas' ? '#057467' : blue;
      text(r.name, x + 6, y, width - 56, 10, navy, true);
      text(r.value, x + width - 6, y, 44, 10, c, true, true);
      text(r.explain, x + 6, y + 5.5, width - 12, 9, slate, false, false, 2);
      if (max > 0) {
        rect(x + 6, y + 12, width - 12, 1.8, '#E7ECF4');
        if (r.size) pdf.setFillColor(c).rect(x + 6, y + 12, ((width - 12) * r.size) / max, 1.8, 'F');
      }
    });
  });
  rect(9, 179, 279, 17, '#E8F0FF');
  text(extra.note, 14, 186, 265, 10, navy, false, false, 2);
  text('Gestão Estratégica   /   ' + data.title, 10, 204, 218, 8.5, slate);
  text('2 / 2', 287, 204, 24, 8.5, slate, true, true);
}
