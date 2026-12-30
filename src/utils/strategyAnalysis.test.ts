import assert from 'node:assert/strict';
import test from 'node:test';
import { analyze, investigate, latest, type Event, type Filter } from './strategyAnalysis';
import { ALL_CENTERS } from './strategicMetrics';
import { ADVANCE, REPAYMENT } from './advances';
import type { Obra, Lancamento } from '../types/construction';
import type { CashRow } from './cashProjection';
const f: Filter = { center: ALL_CENTERS, item: '', party: '', from: '', to: '', ref: '2026-12-01' };
const payment = (id: string, date: string, amount: number, props: Partial<Lancamento> = {}): Lancamento => ({
  id,
  costCenterId: 'c',
  type: 'custo_realizado',
  amount,
  status: 'Pago',
  date,
  description: 'Serviço',
  supplierOrClient: 'Empresa',
  documentNumber: 'NF.12',
  costCategory: 'Serviço',
  ...props,
});
const view = {
  id: 'o',
  code: 'PR',
  registrationYear: 2026,
  startDate: '2026-01-01',
  modality: 'hh',
  contractMode: 'variable',
  costCenters: [{ id: 'c', code: 'c', category: 'Serviço', plannedBudget: 0, monthlyTargets: {} }],
  lancamentos: [
    payment('a', '2025-12-01', 100.11),
    payment('b', '2027-01-02', 30.2),
    payment('z', '2026-02-01', -10.31),
  ],
} as unknown as Obra;
const k = { budget: 0, revenue: 0, result: -120, spend: 120 };
test('histórico por cadastro preserva baixas e estorno de 3 exercícios, sem apontar estouro fictício em HH', () => {
  const a = analyze('cost', view, view, [], f, [], [], [], k);
  assert.equal(a.report.totalSpentCents, 12000);
  assert.equal(a.entries.length, 3);
  assert.ok(!a.sheets.some((s) => s.title === 'Prioridades'));
  const b = analyze('cost', view, view, [], { ...f, from: '2027-01-01' }, [], [], [], k);
  assert.equal(b.report.totalSpentCents, 3020);
  assert.equal(b.entries.length, 1);
});
test('agenda não duplica pagamentos parciais e separa vencidos, 7, 15, 30, 60 e 90 dias', () => {
  const days = [
    '2026-11-30',
    '2026-12-08',
    '2026-12-16',
    '2026-12-31',
    '2027-01-30',
    '2027-03-01',
    '2027-03-02',
  ];
  const o = {
    ...view,
    reportingPendingReceipts: days.map((d, i) =>
      payment('p' + i, d, 100, {
        status: 'Pendente',
        type: 'receita',
        receivableAmount: 60,
        receivedAmount: 40,
        receivableDate: d,
      }),
    ),
  };
  const a = analyze('treasury', o, o, [], f, [], [], [], k);
  assert.deepEqual(
    a.sheets[0].rows.map((r) => r[1]),
    days.map(() => 60),
  );
});
test('conferência manual e importado não altera a base. Baixas iguais em competências diferentes não são duplicatas', () => {
  const e = payment('man', '2026-03-31', 100);
  const r = {
    id: 'imp',
    contraparte: 'Empresa',
    documento: 'NF.12',
    data_baixa: '2026-04-05',
    debito: 100,
    credito: 0,
    categoria_controladoria: 'Serviço',
    item_orcamento: 'Serviço',
    plano_financeiro: 'Serviço',
    codigo_plano: '1',
  } as CashRow;
  const raw = { ...view, lancamentos: [e] };
  const issues = investigate(raw, [r], view, f, [], []);
  assert.equal(issues.length, 1);
  assert.match(issues[0].type, /Manual/);
  assert.equal(e.amount, 100);
  const salary = {
    ...e,
    description: 'Baixa gerencial pela planilha — FPG 26.03',
    documentNumber: 'FPG 26.03',
  };
  assert.equal(
    investigate(
      { ...view, lancamentos: [salary] },
      [{ ...r, descricao_controladoria: 'Salário líquido — FPG 26.02 — conciliado com folha' }],
      view,
      f,
      [],
      [],
    ).length,
    0,
  );
});
test('adiantamento, cliente e devolução ficam vinculados sem quitar duas vezes', () => {
  const o = {
    ...view,
    lancamentos: [
      payment('1', '2026-01-02', 90, { type: 'receita', costCategory: ADVANCE }),
      payment('2', '2026-02-02', 100, { type: 'receita' }),
      payment('3', '2026-02-03', 90, { costCategory: REPAYMENT }),
    ],
  };
  const a = analyze('treasury', o, o, [], f, [], [], [], { spend: 90, budget: 0, revenue: 190, result: 100 });
  assert.deepEqual(
    a.sheets.find((s) => s.title === 'Antecipações')?.rows[0].slice(2, 7),
    [90, 100, 90, 0, 0],
  );
});
test('revisões preservam histórico sem somar novamente uma ação', () => {
  const a: Event = {
    kind: 'action',
    obra_id: 'o',
    subject: 'id',
    revision: 1,
    payload: { status: 'Aberta', note: '', estimate: 123 },
  };
  const b = { ...a, revision: 2, payload: { ...a.payload, status: 'Concluída' } };
  assert.equal(latest([b, a]).size, 1);
  assert.equal(latest([b, a]).get('action:id')?.payload.status, 'Concluída');
});
test('folha registrada entra uma única vez nos custos e nas linhas de exportação', () => {
  const c = 'Mão de Obra Direta';
  const p = payment('m', '2026-09-30', 100, {
    costCategory: c,
    description: 'Baixa gerencial pela planilha — FPG 26.09',
  });
  const v = { ...view, lancamentos: [p] };
  const a = analyze('audit', v, v, [], f, [], [], [], { ...k, spend: 100, result: -100 }, [
    { competencia: '2026-09-01', funcionario: 'Teste', natureza: c, valor: 100 },
  ]);
  assert.deepEqual(a.sheets.find((s) => s.title === 'Conciliação da folha')?.rows[0], [c, 100, 0, 100, 0]);
  assert.equal(a.report.totalSpentCents, 10000);
});
import { jsPDF } from 'jspdf';
import { abc, drawBrief, moduleBrief } from './strategyBrief';
import { areas, type Area } from './strategyAnalysis';

test('dashboard de cada módulo em até duas páginas mesmo com milhares de baixas', () => {
  const large = {
    ...view,
    lancamentos: Array.from({ length: 3200 }, (_, i) =>
      payment(String(i), '2026-02-01', 1, { costCategory: 'Item ' + (i % 30) }),
    ),
  };
  for (const area of Object.keys(areas) as Area[]) {
    const data = analyze(area, large, { ...view, lancamentos: [] }, [], f, [], [], [], {
      budget: 0,
      revenue: 0,
      result: -3200,
      spend: 3200,
    });
    assert.ok(moduleBrief(data).title);
    {
      const pdf = new jsPDF({ orientation: 'landscape' });
      drawBrief(pdf, data, '30/12/2026');
      assert.ok(pdf.getNumberOfPages() <= 2);
      assert.ok(pdf.output('arraybuffer').byteLength > 1000);
    }
    if (area === 'cost') {
      const points = abc(data);
      assert.equal(points.length, 30);
      assert.ok(Math.abs(points.at(-1)!.acc - 100) < 1e-8);
      assert.deepEqual([...new Set(points.map((x) => x.rank))], ['A', 'B', 'C']);
    }
  }
});
