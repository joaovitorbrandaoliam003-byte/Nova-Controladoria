import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDateFilteredObra,
  computeCategoryBreakdown,
  computeCentroCustoSummary,
  computeExpenseReport,
  computeFinancialAdvanceSeries,
  computeMonthlyBillingSeries,
  computeObraCostTimeline,
  computeObraMonthComparison,
  computeObraSummary,
  computePortfolioCostTimeline,
  computePortfolioKpiMetrics,
  computePortfolioSummary,
  exportExpenseReportToCsv,
  exportObraToCsv,
  filterLancamentosByDateRange,
  formatQuantity,
  getCriticalCostCenters,
  getResultadoStatus,
  isIsoDateInRange,
  normalizeDateRange,
} from './finance';
import {
  CORE_COST_PILLARS,
  COST_CATEGORIES,
  COST_CATEGORY_GROUPS,
  collectCustomCostCategories,
  type Obra,
} from '../types/construction';
import { mergeCustomCostCategories, normalizeCategoryName } from './customCategories';

const sampleProfitObra: Obra = {
  id: 'obra-1',
  code: 'OBR-001',
  name: 'Residencial Alpha',
  client: 'Incorporadora Alpha',
  location: 'São Paulo, SP',
  manager: 'Eng. Marcos Silva',
  status: 'Em Andamento',
  startDate: '2026-01-15',
  endDate: '2026-12-20',
  contractValue: 1000000,
  costCenters: [
    {
      id: 'cc-1',
      code: 'CC-01',
      name: 'Fundação e Estrutura',
      category: 'Infraestrutura',
      plannedBudget: 0,
    },
    {
      id: 'cc-2',
      code: 'CC-02',
      name: 'Acabamentos',
      category: 'Acabamento',
      plannedBudget: 0,
    },
  ],
  lancamentos: [
    {
      id: 'lp-cc1',
      costCenterId: 'cc-1',
      type: 'custo_previsto',
      date: '2026-01-20',
      description: 'Previsão fundação',
      supplierOrClient: 'Orçamento Técnico',
      documentNumber: 'PREV-01',
      amount: 400000,
      status: 'Previsto',
    },
    {
      id: 'lp-cc2',
      costCenterId: 'cc-2',
      type: 'custo_previsto',
      date: '2026-02-10',
      description: 'Previsão acabamentos',
      supplierOrClient: 'Orçamento Técnico',
      documentNumber: 'PREV-02',
      amount: 300000,
      status: 'Previsto',
    },
    {
      id: 'l-1',
      costCenterId: 'cc-1',
      type: 'custo_realizado',
      date: '2026-03-10',
      description: 'Concreto usinado',
      supplierOrClient: 'Concreteira SP',
      documentNumber: 'NF-101',
      amount: 350000,
      status: 'Pago',
    },
    {
      id: 'l-2',
      costCenterId: 'cc-2',
      type: 'custo_realizado',
      date: '2026-04-12',
      description: 'Porcelanato',
      supplierOrClient: 'Cerâmica Sul',
      documentNumber: 'NF-102',
      amount: 280000,
      status: 'Pago',
    },
    {
      id: 'l-3',
      costCenterId: null,
      type: 'receita',
      date: '2026-04-01',
      description: 'Medição 01',
      supplierOrClient: 'Incorporadora Alpha',
      documentNumber: 'MED-01',
      amount: 700000,
      status: 'Pago',
    },
  ],
};

test('getResultadoStatus classifies lucro, prejuizo, and equilibrio accurately', () => {
  assert.equal(getResultadoStatus(150000), 'lucro');
  assert.equal(getResultadoStatus(-45000), 'prejuizo');
  assert.equal(getResultadoStatus(0), 'equilibrio');
});

test('computeCentroCustoSummary calculates previsto, realizado, desvio, and situacao', () => {
  const ccSummary = computeCentroCustoSummary(
    sampleProfitObra.costCenters[0],
    sampleProfitObra.lancamentos,
    630000
  );
  assert.equal(ccSummary.orcamentoBase, 0);
  assert.equal(ccSummary.previsto, 400000);
  assert.equal(ccSummary.realizado, 350000);
  assert.equal(ccSummary.desvio, 50000);
  assert.equal(ccSummary.situacao, 'no_orcamento');

  const ccWarning = computeCentroCustoSummary(
    sampleProfitObra.costCenters[1],
    sampleProfitObra.lancamentos,
    630000
  );
  assert.equal(ccWarning.situacao, 'atencao'); // 280k / 300k = 93.3% >= 90%
});

test('computeObraSummary detects lucro and prejuizo correctly and subtracts costs from contract', () => {
  const profitSummary = computeObraSummary(sampleProfitObra);
  assert.equal(profitSummary.orcamentoBase, 0);
  assert.equal(profitSummary.totalPrevisto, 700000);
  assert.equal(profitSummary.totalRealizado, 630000);
  assert.equal(profitSummary.desvioOrcamentario, 70000);
  assert.equal(profitSummary.resultadoPrevisto, 300000); // 1.000.000 - 700.000
  assert.equal(profitSummary.resultadoRealizado, 370000); // 1.000.000 - 630.000
  assert.equal(profitSummary.saldoCaixa, 70000);
  assert.equal(profitSummary.statusResultado, 'lucro');
  assert.equal(profitSummary.centrosEstouradosCount, 0);

  const lossObra: Obra = {
    ...sampleProfitObra,
    id: 'obra-2',
    lancamentos: [
      ...sampleProfitObra.lancamentos,
      {
        id: 'l-4',
        costCenterId: 'cc-2',
        type: 'custo_realizado',
        date: '2026-05-01',
        description: 'Retrabalho fachada',
        supplierOrClient: 'Empreiteira X',
        documentNumber: 'NF-205',
        amount: 500000,
        status: 'Pago',
      },
    ],
  };

  const lossSummary = computeObraSummary(lossObra);
  assert.equal(lossSummary.totalRealizado, 1130000);
  assert.equal(lossSummary.resultadoRealizado, -130000);
  assert.equal(lossSummary.statusResultado, 'prejuizo');
  assert.equal(lossSummary.centrosEstouradosCount, 1);
});

test('computePortfolioSummary aggregates multiple obras accurately', () => {
  const lossObra: Obra = {
    ...sampleProfitObra,
    id: 'obra-2',
    contractValue: 500000,
    costCenters: [
      {
        id: 'cc-x',
        code: 'CC-01',
        name: 'Estrutura',
        category: 'Infraestrutura',
        plannedBudget: 0,
      },
    ],
    lancamentos: [
      {
        id: 'lx-prev',
        costCenterId: 'cc-x',
        type: 'custo_previsto',
        date: '2026-04-01',
        description: 'Previsão aço estrutural',
        supplierOrClient: 'Orçamento Técnico',
        documentNumber: 'PREV-99',
        amount: 400000,
        status: 'Previsto',
      },
      {
        id: 'lx-1',
        costCenterId: 'cc-x',
        type: 'custo_realizado',
        date: '2026-05-01',
        description: 'Aço estrutural',
        supplierOrClient: 'Aços Brasil',
        documentNumber: 'NF-99',
        amount: 600000,
        status: 'Pago',
      },
    ],
  };

  const portfolio = computePortfolioSummary([sampleProfitObra, lossObra]);
  assert.equal(portfolio.totalObras, 2);
  assert.equal(portfolio.obrasEmLucro, 1);
  assert.equal(portfolio.obrasEmPrejuizo, 1);
  assert.equal(portfolio.receitaTotalContratada, 1500000);
  assert.equal(portfolio.orcamentoBaseTotal, 0);
  assert.equal(portfolio.custoTotalPrevisto, 1100000);
  assert.equal(portfolio.custoTotalRealizado, 1230000);
  assert.equal(portfolio.resultadoTotalRealizado, 270000);
  assert.equal(portfolio.statusConsolidado, 'lucro');
});

test('exportObraToCsv outputs structured semicolon CSV with unit, quantity, and unit price', () => {
  const concIdx = sampleProfitObra.lancamentos.findIndex((l) => l.id === 'l-1');
  const itemizedObra: Obra = {
    ...sampleProfitObra,
    lancamentos: sampleProfitObra.lancamentos.map((l, idx) =>
      idx === concIdx
        ? {
            ...l,
            unit: 'm³',
            quantity: 100,
            unitPrice: 3500,
          }
        : l
    ),
  };
  const csv = exportObraToCsv(itemizedObra);
  assert.ok(csv.includes('Residencial Alpha'));
  assert.ok(csv.includes('CC-01'));
  assert.ok(csv.includes('Concreto usinado'));
  assert.ok(csv.includes('Unidade;Quantidade;Valor Unitario (R$)'));
  assert.ok(csv.includes(';m³;100;3500.00;'));
  assert.ok(csv.includes('LUCRO'));
  assert.equal(formatQuantity(12.5), '12,5');
});

test('computeObraCostTimeline builds chronological series strictly from custo_previsto and custo_realizado', () => {
  const timeline = computeObraCostTimeline(sampleProfitObra);
  const summary = computeObraSummary(sampleProfitObra);

  assert.equal(timeline.length, 12); // Jan/26 to Dez/26
  assert.equal(timeline[0].monthKey, '2026-01');
  assert.equal(timeline[0].label, 'Jan/26');
  assert.equal(timeline[timeline.length - 1].monthKey, '2026-12');

  const last = timeline[timeline.length - 1];
  assert.ok(Math.abs(last.previstoAcumulado - summary.totalPrevisto) < 0.05);
  assert.ok(Math.abs(last.realizadoAcumulado - summary.totalRealizado) < 0.05);
  assert.ok(Math.abs(last.desvioAcumulado - summary.desvioOrcamentario) < 0.05);

  const jan = timeline.find((p) => p.monthKey === '2026-01');
  assert.ok(jan);
  assert.equal(jan.previstoPeriodo, 400000);
  assert.equal(jan.orcamentoBasePeriodo, 0);

  // March entry (350,000) appears in 2026-03
  const march = timeline.find((p) => p.monthKey === '2026-03');
  assert.ok(march);
  assert.equal(march.realizadoPeriodo, 350000);
  assert.equal(march.realizadoAcumulado, 350000);
});

test('computeObraCostTimeline extends timeline for entries outside planned dates and reflects overrun', () => {
  const extendedObra: Obra = {
    ...sampleProfitObra,
    startDate: '2026-03-01',
    endDate: '2026-04-30',
    lancamentos: [
      ...sampleProfitObra.lancamentos,
      {
        id: 'l-extra',
        costCenterId: 'cc-1',
        type: 'custo_realizado',
        date: '2026-06-15',
        description: 'Serviço pós-prazo',
        supplierOrClient: 'Empreiteira Y',
        documentNumber: 'NF-900',
        amount: 200000,
        status: 'Pago',
      },
    ],
  };

  const timeline = computeObraCostTimeline(extendedObra);
  assert.equal(timeline[0].monthKey, '2026-01'); // Jan entry pulls start back to 2026-01
  assert.equal(timeline[timeline.length - 1].monthKey, '2026-06');
  const last = timeline[timeline.length - 1];
  assert.equal(last.realizadoAcumulado, 830000);
  assert.equal(last.previstoAcumulado, 700000);
  assert.equal(last.desvioAcumulado, -130000);
});

test('computeObraCostTimeline filters strictly by costCenterId and ignores legacy plannedBudget/monthlyTargets', () => {
  const legacyObra: Obra = {
    ...sampleProfitObra,
    startDate: '2026-01-01',
    endDate: '2026-04-30',
    costCenters: [
      {
        ...sampleProfitObra.costCenters[0],
        plannedBudget: 999999,
        monthlyTargets: { '2026-01': 500000 },
      },
      {
        ...sampleProfitObra.costCenters[1],
        plannedBudget: 888888,
      },
    ],
  };

  const cc1Timeline = computeObraCostTimeline(legacyObra, 'cc-1');
  assert.equal(cc1Timeline[0].previstoPeriodo, 400000);
  assert.equal(cc1Timeline[1].previstoPeriodo, 0);
  assert.equal(cc1Timeline[2].realizadoPeriodo, 350000);
  assert.equal(cc1Timeline[3].previstoAcumulado, 400000);
});

test('computeObraMonthComparison compares launched custo_previsto vs custo_realizado per cost center', () => {
  const targetedObra: Obra = {
    ...sampleProfitObra,
    startDate: '2026-01-01',
    endDate: '2026-04-30',
    lancamentos: [
      {
        id: 'm-prev-1',
        costCenterId: 'cc-1',
        type: 'custo_previsto',
        date: '2026-03-05',
        description: 'Previsto março CC-01',
        supplierOrClient: 'Orçamento',
        documentNumber: 'P-01',
        amount: 300000,
        status: 'Previsto',
      },
      {
        id: 'm-prev-2',
        costCenterId: 'cc-2',
        type: 'custo_previsto',
        date: '2026-03-05',
        description: 'Previsto março CC-02',
        supplierOrClient: 'Orçamento',
        documentNumber: 'P-02',
        amount: 75000,
        status: 'Previsto',
      },
      {
        id: 'm-real-1',
        costCenterId: 'cc-1',
        type: 'custo_realizado',
        date: '2026-03-10',
        description: 'Gasto março CC-01',
        supplierOrClient: 'Concreteira SP',
        documentNumber: 'NF-101',
        amount: 350000,
        status: 'Pago',
      },
    ],
  };

  const comp = computeObraMonthComparison(targetedObra, '2026-03');
  assert.equal(comp.label, 'Mar/26');
  assert.equal(comp.totalMetaMensal, 375000);
  assert.equal(comp.totalRealizadoMensal, 350000);
  assert.equal(comp.totalDesvioMensal, 25000);

  const cc1 = comp.items.find((i) => i.costCenterId === 'cc-1')!;
  assert.equal(cc1.metaBaseMensal, 0);
  assert.equal(cc1.metasLancadasMensal, 300000);
  assert.equal(cc1.metaMensal, 300000);
  assert.equal(cc1.realizadoMensal, 350000);
  assert.equal(cc1.desvioMensal, -50000);
  assert.equal(cc1.situacao, 'estourado');

  const cc2 = comp.items.find((i) => i.costCenterId === 'cc-2')!;
  assert.equal(cc2.metaMensal, 75000);
  assert.equal(cc2.realizadoMensal, 0);
  assert.equal(cc2.situacao, 'no_orcamento');
});

test('computePortfolioCostTimeline and getCriticalCostCenters aggregate across obras accurately', () => {
  const overrunObra: Obra = {
    ...sampleProfitObra,
    id: 'obra-overrun',
    code: 'OBR-002',
    name: 'Obra Crítica',
    startDate: '2026-02-01',
    endDate: '2026-04-30',
    costCenters: [
      {
        id: 'cc-o1',
        code: 'CC-01',
        name: 'Estrutura Crítica',
        category: 'Estrutura',
        plannedBudget: 0,
      },
    ],
    lancamentos: [
      {
        id: 'lo-prev',
        costCenterId: 'cc-o1',
        type: 'custo_previsto',
        date: '2026-02-15',
        description: 'Previsão estrutura',
        supplierOrClient: 'Orçamento',
        documentNumber: 'P-88',
        amount: 200000,
        status: 'Previsto',
      },
      {
        id: 'lo-1',
        costCenterId: 'cc-o1',
        type: 'custo_realizado',
        date: '2026-03-10',
        description: 'Aço adicional',
        supplierOrClient: 'Fornecedor',
        documentNumber: 'NF-88',
        amount: 260000,
        status: 'Pago',
      },
    ],
  };

  const timeline = computePortfolioCostTimeline([sampleProfitObra, overrunObra]);
  assert.equal(timeline[0].monthKey, '2026-01');
  const last = timeline[timeline.length - 1];
  assert.ok(Math.abs(last.previstoAcumulado - 900000) < 0.05);
  assert.ok(Math.abs(last.realizadoAcumulado - 890000) < 0.05);

  const alerts = getCriticalCostCenters([sampleProfitObra, overrunObra]);
  assert.equal(alerts[0].obraCode, 'OBR-002');
  assert.equal(alerts[0].situacao, 'estourado');
  assert.equal(alerts[0].desvio, -60000);
  assert.equal(alerts[1].obraCode, 'OBR-001');
  assert.equal(alerts[1].situacao, 'atencao');
});

test('computeCategoryBreakdown tracks Equipamentos, Ferramentas, Estruturas Metálicas, Salários, and Encargos', () => {
  const obraWith5Pillars: Obra = {
    ...sampleProfitObra,
    id: 'obra-pillars',
    costCenters: [
      { id: 'c1', code: 'CC-01', name: 'Equipamentos', category: 'Equipamentos', plannedBudget: 0 },
      { id: 'c2', code: 'CC-02', name: 'Ferramentas', category: 'Ferramentas', plannedBudget: 0 },
      { id: 'c3', code: 'CC-03', name: 'Estruturas', category: 'Estruturas Metálicas', plannedBudget: 0 },
      { id: 'c4', code: 'CC-04', name: 'Salários', category: 'Salários', plannedBudget: 0 },
      { id: 'c5', code: 'CC-05', name: 'Encargos', category: 'Encargos', plannedBudget: 0 },
    ],
    lancamentos: [
      {
        id: 'lp-p3',
        costCenterId: 'c3',
        costCategory: 'Estruturas Metálicas',
        type: 'custo_previsto',
        date: '2026-02-01',
        description: 'Previsão estruturas metálicas',
        supplierOrClient: 'Orçamento',
        documentNumber: 'P-3',
        amount: 250000,
        status: 'Previsto',
      },
      {
        id: 'lp-p5',
        costCenterId: 'c5',
        costCategory: 'Encargos',
        type: 'custo_previsto',
        date: '2026-02-01',
        description: 'Previsão encargos',
        supplierOrClient: 'Orçamento',
        documentNumber: 'P-5',
        amount: 95000,
        status: 'Previsto',
      },
      {
        id: 'lp-1',
        costCenterId: 'c1',
        costCategory: 'Equipamentos',
        type: 'custo_realizado',
        date: '2026-03-01',
        description: 'Locação de grua',
        supplierOrClient: 'Locadora X',
        documentNumber: 'NF-1',
        amount: 90000,
        status: 'Pago',
      },
      {
        id: 'lp-2',
        costCenterId: 'c3',
        costCategory: 'Estruturas Metálicas',
        type: 'custo_realizado',
        date: '2026-03-05',
        description: 'Treliças metálicas',
        supplierOrClient: 'Metalúrgica Y',
        documentNumber: 'NF-2',
        amount: 275000,
        status: 'Pago',
      },
      {
        id: 'lp-3',
        costCenterId: 'c4',
        costCategory: 'Encargos',
        type: 'custo_realizado',
        date: '2026-03-10',
        description: 'Guias INSS/FGTS',
        supplierOrClient: 'Receita Federal',
        documentNumber: 'GPS-1',
        amount: 98000,
        status: 'Pago',
      },
    ],
  };

  const breakdown = computeCategoryBreakdown([obraWith5Pillars]);
  for (const pillar of CORE_COST_PILLARS) {
    assert.ok(breakdown.some((b) => b.category === pillar && b.isCorePillar));
  }

  const metal = breakdown.find((b) => b.category === 'Estruturas Metálicas')!;
  assert.equal(metal.previsto, 250000);
  assert.equal(metal.realizado, 275000);
  assert.equal(metal.desvio, -25000);

  const encargos = breakdown.find((b) => b.category === 'Encargos')!;
  assert.equal(encargos.previsto, 95000);
  assert.equal(encargos.realizado, 98000);
});

test('computeMonthlyBillingSeries computes monthly faturamento, payment split, and saldoMes', () => {
  const series = computeMonthlyBillingSeries([sampleProfitObra]);
  const apr = series.find((s) => s.monthKey === '2026-04')!;
  assert.equal(apr.faturamentoMedido, 700000);
  assert.equal(apr.faturamentoPago, 700000);
  assert.equal(apr.faturamentoPendente, 0);
  assert.equal(apr.custoRealizado, 280000);
  assert.equal(apr.saldoMes, 420000);
  assert.equal(apr.medicoesCount, 1);

  const mar = series.find((s) => s.monthKey === '2026-03')!;
  assert.equal(mar.faturamentoMedido, 0);
  assert.equal(mar.custoRealizado, 350000);
  assert.equal(mar.saldoMes, -350000);
});

test('computeCategoryBreakdown handles 1 Obra = 1 Centro de Custo (Geral) with categorized expenses', () => {
  const singleCcObra: Obra = {
    ...sampleProfitObra,
    id: 'obra-single-cc',
    costCenters: [
      {
        id: 'cc-global',
        code: 'CC-001',
        name: 'CC — Obra Única',
        category: 'Geral',
        plannedBudget: 500000, // legacy value MUST be ignored
      },
    ],
    lancamentos: [
      {
        id: 'ls-prev',
        costCenterId: 'cc-global',
        costCategory: 'Equipamentos',
        type: 'custo_previsto',
        date: '2026-03-01',
        description: 'Previsão geral',
        supplierOrClient: 'Orçamento',
        documentNumber: 'PREV-1',
        amount: 500000,
        status: 'Previsto',
      },
      {
        id: 'ls-1',
        costCenterId: 'cc-global',
        costCategory: 'Equipamentos',
        type: 'custo_realizado',
        date: '2026-03-01',
        description: 'Grua',
        supplierOrClient: 'Locadora',
        documentNumber: 'NF-1',
        amount: 120000,
        status: 'Pago',
      },
      {
        id: 'ls-2',
        costCenterId: 'cc-global',
        costCategory: 'Salários',
        type: 'custo_realizado',
        date: '2026-03-15',
        description: 'Folha',
        supplierOrClient: 'Interna',
        documentNumber: 'FP-1',
        amount: 180000,
        status: 'Pago',
      },
    ],
  };

  const breakdown = computeCategoryBreakdown([singleCcObra]);
  assert.equal(breakdown.some((b) => b.category === 'Geral'), false);
  const eq = breakdown.find((b) => b.category === 'Equipamentos')!;
  assert.equal(eq.realizado, 120000);
  const sal = breakdown.find((b) => b.category === 'Salários')!;
  assert.equal(sal.realizado, 180000);

  const summary = computeObraSummary(singleCcObra);
  assert.equal(summary.orcamentoBase, 0);
  assert.equal(summary.totalPrevisto, 500000);
  assert.equal(summary.totalRealizado, 300000);
  assert.equal(summary.desvioOrcamentario, 200000);
});

test('computeExpenseReport aggregates Previsto vs Realizado across single-CC obras and exports CSV', () => {
  const obraA: Obra = {
    ...sampleProfitObra,
    id: 'obra-r1',
    code: 'OBR-010',
    name: 'Galpão Industrial Sul',
    startDate: '2026-01-01',
    endDate: '2026-04-30',
    costCenters: [
      {
        id: 'cc-r1',
        code: 'CC-010',
        name: 'CC — Galpão Industrial Sul',
        category: 'Geral',
        plannedBudget: 400000, // legacy plannedBudget MUST be ignored
      },
    ],
    lancamentos: [
      {
        id: 'lr-1',
        costCenterId: 'cc-r1',
        costCategory: 'Equipamentos',
        type: 'custo_realizado',
        date: '2026-02-10',
        description: 'Locação de guindaste',
        unit: 'diária',
        quantity: 10,
        unitPrice: 5000,
        supplierOrClient: 'Locadora Sul',
        documentNumber: 'NF-501',
        amount: 50000,
        status: 'Pago',
      },
      {
        id: 'lr-2',
        costCenterId: 'cc-r1',
        costCategory: 'Salários',
        type: 'custo_realizado',
        date: '2026-03-15',
        description: 'Folha de obra março',
        unit: 'mês',
        quantity: 1,
        unitPrice: 150000,
        supplierOrClient: 'Equipe Própria',
        documentNumber: 'FP-03',
        amount: 150000,
        status: 'Pendente',
      },
      {
        id: 'lp-add',
        costCenterId: 'cc-r1',
        costCategory: 'Estruturas Metálicas',
        type: 'custo_previsto',
        date: '2026-03-01',
        description: 'Previsão cobertura metálica',
        unit: 't',
        quantity: 5,
        unitPrice: 20000,
        supplierOrClient: 'Metalúrgica Alfa',
        documentNumber: 'PREV-01',
        amount: 100000,
        status: 'Previsto',
      },
      {
        id: 'rec-1',
        costCenterId: null,
        type: 'receita',
        date: '2026-03-20',
        description: 'Medição 01',
        supplierOrClient: 'Incorporadora Alpha',
        documentNumber: 'MED-10',
        amount: 450000,
        status: 'Pago',
      },
    ],
  };

  const fullReport = computeExpenseReport([obraA]);
  assert.equal(fullReport.totalObras, 1);
  assert.equal(fullReport.receitaContratadaTotal, 1000000);
  assert.equal(fullReport.receitaMedidaTotal, 450000);
  assert.equal(fullReport.receitaRecebidaTotal, 450000);
  assert.equal(fullReport.orcamentoBaseTotal, 0);
  assert.equal(fullReport.aditivosPrevistosTotal, 100000);
  assert.equal(fullReport.previstoTotal, 100000); // strictly launched custo_previsto
  assert.equal(fullReport.realizadoTotal, 200000); // strictly custo_realizado
  assert.equal(fullReport.comprometidoTotal, 200000);
  assert.equal(fullReport.pagoTotal, 50000);
  assert.equal(fullReport.pendenteTotal, 150000);
  assert.equal(fullReport.desvioTotal, -100000); // 100k previsto - 200k realizado
  assert.equal(fullReport.resultadoPrevistoTotal, 900000); // 1M contrato - 100k previsto
  assert.equal(fullReport.resultadoRealizadoTotal, 800000); // 1M contrato - 200k realizado
  assert.equal(fullReport.margemRealizadaPercent, 80);
  assert.equal(fullReport.saldoCaixaReal, 400000);
  assert.equal(fullReport.byObra[0].ccCode, 'CC-010');
  assert.equal(fullReport.byObra[0].ccName, 'CC — Galpão Industrial Sul');
  assert.equal(fullReport.byObra[0].orcamentoBase, 0);
  assert.equal(fullReport.byObra[0].previstoTotal, 100000);
  assert.equal(fullReport.bySupplier[0].supplier, 'Equipe Própria');
  assert.equal(fullReport.bySupplier[0].realizadoTotal, 150000);
  assert.equal(fullReport.items.length, 3);

  const obraSummary = computeObraSummary(obraA);
  assert.equal(obraSummary.orcamentoBase, 0);
  assert.equal(obraSummary.totalLancamentosPrevistos, 100000);
  assert.equal(obraSummary.totalPrevisto, 100000);
  assert.equal(obraSummary.totalRealizado, 200000);
  assert.equal(obraSummary.desvioOrcamentario, -100000);

  const marchRow = fullReport.byMonth.find((m) => m.monthKey === '2026-03')!;
  assert.equal(marchRow.orcamentoBasePeriodo, 0);
  assert.equal(marchRow.lancamentosPrevistosPeriodo, 100000);
  assert.equal(marchRow.previstoPeriodo, 100000);
  assert.equal(marchRow.realizadoPeriodo, 150000);
  assert.equal(marchRow.receitaMedidaPeriodo, 450000);
  assert.equal(marchRow.saldoCaixaPeriodo, 300000);

  const timeline = computeObraCostTimeline(obraA);
  const marchPoint = timeline.find((p) => p.monthKey === '2026-03')!;
  assert.equal(marchPoint.orcamentoBasePeriodo, 0);
  assert.equal(marchPoint.lancamentoPrevistoPeriodo, 100000);
  assert.equal(marchPoint.previstoPeriodo, 100000);
  assert.equal(marchPoint.realizadoPeriodo, 150000);
  assert.equal(timeline[timeline.length - 1].previstoAcumulado, 100000);

  const marchComp = computeObraMonthComparison(obraA, '2026-03');
  assert.equal(marchComp.items[0].metaBaseMensal, 0);
  assert.equal(marchComp.items[0].metasLancadasMensal, 100000);
  assert.equal(marchComp.items[0].metaMensal, 100000);
  assert.equal(marchComp.items[0].realizadoMensal, 150000);

  const catBreakdown = computeCategoryBreakdown([obraA]);
  const metalCat = catBreakdown.find((c) => c.category === 'Estruturas Metálicas')!;
  assert.equal(metalCat.orcamentoBase, 0);
  assert.equal(metalCat.lancamentosPrevistos, 100000);
  assert.equal(metalCat.previsto, 100000);
  assert.equal(metalCat.realizado, 0);

  // Month range filter (2026-03 only: 100k previsto, 150k realizado)
  const marchReport = computeExpenseReport([obraA], {
    monthFrom: '2026-03',
    monthTo: '2026-03',
  });
  assert.equal(marchReport.orcamentoBaseTotal, 0);
  assert.equal(marchReport.aditivosPrevistosTotal, 100000);
  assert.equal(marchReport.previstoTotal, 100000);
  assert.equal(marchReport.realizadoTotal, 150000);
  assert.equal(marchReport.comprometidoTotal, 150000);
  assert.equal(marchReport.items.length, 2);

  // Category filter
  const equipReport = computeExpenseReport([obraA], { category: 'Equipamentos' });
  assert.equal(equipReport.realizadoTotal, 50000);
  assert.equal(equipReport.items.length, 1);

  const csv = exportExpenseReportToCsv(fullReport);
  assert.ok(csv.includes('RELATORIO GERENCIAL DE CONTROLADORIA - PREVISTO VS REALIZADO'));
  assert.ok(csv.includes('RESUMO POR OBRA E CENTRO DE CUSTO UNICO'));
  assert.ok(csv.includes('CURVA ABC POR FORNECEDOR / CREDOR'));
  assert.ok(csv.includes('EXTRATO DISCRIMINADO - CUSTO PREVISTO VS CUSTO REALIZADO'));
  assert.ok(csv.includes('Custo Previsto (R$);Custo Realizado Gasto (R$)'));
  assert.ok(csv.includes('CC-010'));
  assert.ok(csv.includes('Locação de guindaste'));
  assert.ok(csv.includes('100000.00'));
  assert.ok(csv.includes('200000.00'));
});

test('expanded COST_CATEGORY_GROUPS and collectCustomCostCategories handle broad and custom cost natures', () => {
  assert.ok(COST_CATEGORY_GROUPS.length >= 5);
  assert.ok(COST_CATEGORIES.length >= 30);
  assert.ok((COST_CATEGORIES as readonly string[]).includes('Locação de Máquinas e Andaimes'));
  assert.ok((COST_CATEGORIES as readonly string[]).includes('Impostos e Tributos'));
  assert.ok((COST_CATEGORIES as readonly string[]).includes('Concreto, Aço e Formas'));

  const obraWithCustom: Obra = {
    id: 'obra-custom',
    code: 'OBR-C1',
    name: 'Galpão Industrial',
    client: 'Cliente Teste',
    location: 'SP',
    manager: 'Eng. Silva',
    status: 'Em Andamento',
    startDate: '2026-01-01',
    endDate: '2026-06-30',
    contractValue: 800000,
    costCenters: [
      {
        id: 'cc-c1',
        code: 'OBR-C1',
        name: 'Galpão Industrial',
        category: 'Geral',
        plannedBudget: 0,
      },
    ],
    lancamentos: [
      {
        id: 'lc-1',
        costCenterId: 'cc-c1',
        costCategory: 'Locação de Máquinas e Andaimes',
        type: 'custo_realizado',
        date: '2026-02-10',
        description: 'Plataforma elevatória',
        supplierOrClient: 'Locadora X',
        documentNumber: 'NF-10',
        amount: 25000,
        status: 'Pago',
      },
      {
        id: 'lc-2',
        costCenterId: 'cc-c1',
        costCategory: 'Climatização / HVAC',
        type: 'custo_realizado',
        date: '2026-02-15',
        description: 'Chiller industrial',
        supplierOrClient: 'TermoSul',
        documentNumber: 'NF-11',
        amount: 95000,
        status: 'Pago',
      },
    ],
  };

  const customCats = collectCustomCostCategories([obraWithCustom]);
  assert.deepEqual(customCats, ['Climatização / HVAC']);

  const breakdown = computeCategoryBreakdown([obraWithCustom], [
    'Climatização / HVAC',
    'Energia Solar',
  ]);
  assert.ok(breakdown.some((b) => b.category === 'Locação de Máquinas e Andaimes' && b.realizado === 25000));
  assert.ok(breakdown.some((b) => b.category === 'Climatização / HVAC' && b.realizado === 95000));
  assert.ok(breakdown.some((b) => b.category === 'Energia Solar' && b.realizado === 0));

  const customReport = computeExpenseReport([obraWithCustom], {
    category: 'Climatização / HVAC',
  });
  assert.equal(customReport.realizadoTotal, 95000);
  assert.equal(customReport.items.length, 1);

  assert.equal(normalizeCategoryName('  Automação   Predial  '), 'Automação Predial');
  const merged = mergeCustomCostCategories(
    [obraWithCustom],
    ['Automação Predial', 'Equipamentos', '  SPDA e Aterramento ']
  );
  assert.deepEqual(merged, [
    'Automação Predial',
    'Climatização / HVAC',
    'SPDA e Aterramento',
  ]);
});

test('regression SVO5 Mina Cuiaba: legacy plannedBudget never sums with contract or previsto, and costs subtract from contract', () => {
  const svo5Obra: Obra = {
    id: 'obra-svo5',
    code: 'PR 2024 273',
    name: 'Contratação Construção Sistema SVO5 – Mina Cuiabá',
    client: 'AngloGold',
    location: 'Sabará, MG',
    manager: 'Eng. Responsável',
    status: 'Em Andamento',
    startDate: '2026-01-01',
    endDate: '2026-12-31',
    contractValue: 8082040.06,
    costCenters: [
      {
        id: 'cc-svo5',
        code: 'PR 2024 273',
        name: 'Contratação Construção Sistema SVO5 – Mina Cuiabá',
        category: 'Geral',
        // Legacy row saved with planned_budget = contract_value in production DB:
        plannedBudget: 8082040.06,
        monthlyTargets: { '2026-01': 8082040.06 },
      },
    ],
    lancamentos: [
      {
        id: 'sal-1',
        costCenterId: 'cc-svo5',
        costCategory: 'Salários',
        type: 'custo_previsto',
        date: '2026-01-15',
        description: 'Previsão folha de salários',
        supplierOrClient: 'Folha',
        documentNumber: 'PREV-001',
        amount: 747047.64,
        status: 'Previsto',
      },
    ],
  };

  const s1 = computeObraSummary(svo5Obra);
  assert.equal(s1.receitaContratada, 8082040.06);
  assert.equal(s1.orcamentoBase, 0);
  assert.equal(s1.totalPrevisto, 747047.64);
  assert.equal(s1.totalRealizado, 0);
  assert.equal(Math.round(s1.resultadoPrevisto * 100) / 100, 7334992.42); // 8.082.040,06 - 747.047,64
  assert.equal(s1.resultadoRealizado, 8082040.06); // 8.082.040,06 - 0
  assert.equal(s1.desvioOrcamentario, 747047.64);

  const withRealizedExpense: Obra = {
    ...svo5Obra,
    lancamentos: [
      ...svo5Obra.lancamentos,
      {
        id: 'gasto-1',
        costCenterId: 'cc-svo5',
        costCategory: 'Salários',
        type: 'custo_realizado',
        date: '2026-02-05',
        description: 'Pagamento folha fevereiro',
        supplierOrClient: 'Folha',
        documentNumber: 'FP-02',
        amount: 100000,
        status: 'Pago',
      },
    ],
  };

  const s2 = computeObraSummary(withRealizedExpense);
  assert.equal(s2.receitaContratada, 8082040.06);
  assert.equal(s2.totalPrevisto, 747047.64);
  assert.equal(s2.totalRealizado, 100000);
  assert.equal(Math.round(s2.resultadoPrevisto * 100) / 100, 7334992.42);
  assert.equal(Math.round(s2.resultadoRealizado * 100) / 100, 7982040.06); // 8.082.040,06 - 100.000
  assert.equal(Math.round(s2.desvioOrcamentario * 100) / 100, 647047.64); // 747.047,64 - 100.000
});

test('computeFinancialAdvanceSeries produces monthly planned vs real spending and cumulative progress percentages', () => {
  const series = computeFinancialAdvanceSeries(sampleProfitObra);
  assert.equal(series.length, 12);

  // Jan: 400k previstoMensal, 0 gastoRealMensal
  assert.equal(series[0].monthKey, '2026-01');
  assert.equal(series[0].previstoMensal, 400000);
  assert.equal(series[0].gastoRealMensal, 0);
  assert.equal(series[0].previstoAcumulado, 400000);
  assert.equal(series[0].avancoPrevistoPercent, 57.1); // 400k / 700k = 57.1%
  assert.equal(series[0].avancoRealPercent, 0);
  assert.equal(series[0].isMonthOverrun, false);

  // Mar: 0 previstoMensal, 350k gastoRealMensal -> month overrun true, accumulated still below 700k
  const mar = series.find((p) => p.monthKey === '2026-03')!;
  assert.equal(mar.previstoMensal, 0);
  assert.equal(mar.gastoRealMensal, 350000);
  assert.equal(mar.desvioMensal, -350000);
  assert.equal(mar.isMonthOverrun, true);
  assert.equal(mar.previstoAcumulado, 700000);
  assert.equal(mar.gastoRealAcumulado, 350000);
  assert.equal(mar.avancoPrevistoPercent, 100);
  assert.equal(mar.avancoRealPercent, 50); // 350k / 700k = 50%
  assert.equal(mar.consumoContratoPercent, 35); // 350k / 1M = 35%
  assert.equal(mar.isAccumulatedOverrun, false);

  // Final month: 630k / 700k = 90% advance, 63% of contract
  const last = series[series.length - 1];
  assert.equal(last.gastoRealAcumulado, 630000);
  assert.equal(last.avancoRealPercent, 90);
  assert.equal(last.consumoContratoPercent, 63);
  assert.equal(last.saldoAcumulado, 70000);
});

test('normalizeDateRange, isIsoDateInRange, and filterLancamentosByDateRange handle inclusive, open, and swapped ranges', () => {
  const empty = normalizeDateRange('', '');
  assert.equal(empty.isActive, false);

  const swapped = normalizeDateRange('2026-04-30', '2026-02-01');
  assert.equal(swapped.isActive, true);
  assert.equal(swapped.wasSwapped, true);
  assert.equal(swapped.from, '2026-02-01');
  assert.equal(swapped.to, '2026-04-30');

  assert.equal(isIsoDateInRange('2026-02-10', '2026-02-10', '2026-03-10'), true); // inclusive start
  assert.equal(isIsoDateInRange('2026-03-10', '2026-02-10', '2026-03-10'), true); // inclusive end
  assert.equal(isIsoDateInRange('2026-02-09', '2026-02-10', '2026-03-10'), false);
  assert.equal(isIsoDateInRange('2026-03-11', '2026-02-10', '2026-03-10'), false);
  assert.equal(isIsoDateInRange('2026-03-10', '2026-02-10', ''), true); // open end
  assert.equal(isIsoDateInRange('2026-01-20', '', '2026-02-10'), true); // open start

  const febToMar = filterLancamentosByDateRange(
    sampleProfitObra.lancamentos,
    '2026-02-01',
    '2026-03-31'
  );
  assert.deepEqual(
    febToMar.map((l) => l.id),
    ['lp-cc2', 'l-1']
  );

  // Swapped bounds still produce the same inclusive interval
  const swappedFiltered = filterLancamentosByDateRange(
    sampleProfitObra.lancamentos,
    '2026-03-31',
    '2026-02-01'
  );
  assert.deepEqual(
    swappedFiltered.map((l) => l.id),
    ['lp-cc2', 'l-1']
  );
});

test('buildDateFilteredObra scopes timeline, category breakdown, and billing charts strictly to the selected period', () => {
  const scopedObra = buildDateFilteredObra(sampleProfitObra, '2026-02-01', '2026-03-31');
  assert.equal(scopedObra.contractValue, sampleProfitObra.contractValue);
  assert.equal(scopedObra.lancamentos.length, 2);

  const timeline = computeObraCostTimeline(scopedObra);
  assert.deepEqual(
    timeline.map((p) => p.monthKey),
    ['2026-02', '2026-03']
  );
  assert.equal(timeline[0].previstoPeriodo, 300000);
  assert.equal(timeline[0].realizadoPeriodo, 0);
  assert.equal(timeline[1].previstoPeriodo, 0);
  assert.equal(timeline[1].realizadoPeriodo, 350000);
  assert.equal(timeline[1].previstoAcumulado, 300000);
  assert.equal(timeline[1].realizadoAcumulado, 350000);

  const billing = computeMonthlyBillingSeries([scopedObra]);
  assert.deepEqual(
    billing.map((b) => b.monthKey),
    ['2026-02', '2026-03']
  );
  assert.equal(billing[1].custoRealizado, 350000);
  assert.equal(billing[1].faturamentoMedido, 0);

  const categories = computeCategoryBreakdown([scopedObra]);
  const infra = categories.find((c) => c.category === 'Infraestrutura')!;
  const acabamento = categories.find((c) => c.category === 'Acabamento')!;
  assert.equal(infra.realizado, 350000);
  assert.equal(infra.previsto, 0);
  assert.equal(acabamento.previsto, 300000);
  assert.equal(acabamento.realizado, 0);

  // Empty range yields 0 totals for the selected window
  const emptyScoped = buildDateFilteredObra(sampleProfitObra, '2026-11-01', '2026-11-30');
  assert.equal(emptyScoped.lancamentos.length, 0);
  const emptyTimeline = computeObraCostTimeline(emptyScoped);
  assert.deepEqual(
    emptyTimeline.map((p) => p.monthKey),
    ['2026-11']
  );
  assert.equal(emptyTimeline[0].previstoAcumulado, 0);
  assert.equal(emptyTimeline[0].realizadoAcumulado, 0);
});

test('computePortfolioKpiMetrics derives contract composition, cashflow ratios, and health counts cleanly', () => {
  const metrics = computePortfolioKpiMetrics([sampleProfitObra]);
  assert.equal(metrics.receitaContratada, 1000000);
  assert.equal(metrics.receitaMedida, 700000);
  assert.equal(metrics.receitaAMedir, 300000);
  assert.equal(metrics.percentualMedido, 70);
  assert.equal(metrics.receitaRecebida, 700000);
  assert.equal(metrics.receitaAReceber, 0);
  assert.equal(metrics.percentualRecebidoSobreMedido, 100);

  assert.equal(metrics.custoPrevisto, 700000);
  assert.equal(metrics.percentualPrevistoSobreContrato, 70);
  assert.equal(metrics.margemPrevista, 300000);
  assert.equal(metrics.margemPrevistaPercent, 30);

  assert.equal(metrics.custoRealizado, 630000);
  assert.equal(metrics.percentualExecucaoPrevisto, 90);
  assert.equal(metrics.percentualConsumoContrato, 63);
  assert.equal(metrics.saldoOrcamentario, 70000);
  assert.equal(metrics.resultadoRealizado, 370000);
  assert.equal(metrics.margemRealizadaPercent, 37);
  assert.equal(metrics.economiaVsPrevisto, 70000);

  // Composition: 63% spent (630k), 7% remaining planned (70k), 30% free margin (300k)
  assert.equal(metrics.composition.gastoPercent, 63);
  assert.equal(metrics.composition.previstoRestante, 70000);
  assert.equal(metrics.composition.previstoRestantePercent, 7);
  assert.equal(metrics.composition.margemLivre, 300000);
  assert.equal(metrics.composition.margemLivrePercent, 30);
  assert.equal(metrics.composition.excessoSobreContrato, 0);

  assert.equal(metrics.totalObras, 1);
  assert.equal(metrics.obrasEmLucro, 1);
  assert.equal(metrics.obrasEmPrejuizo, 0);
  assert.equal(metrics.atencaoCount, 1); // cc-2 is at 93.3%
  assert.equal(metrics.estouradosCount, 0);
  assert.equal(metrics.noOrcamentoCount, 1);

  // Trend & pending indicators
  assert.equal(metrics.margemVariacaoPp, 7); // 37% realized vs 30% planned -> +7.0 p.p.
  assert.equal(metrics.margemTrend, 'up');
  assert.equal(metrics.receitaTrend, 'up'); // 70% medido > 0
  assert.equal(metrics.custoVariacaoPrevistoPercent, -10); // 630k vs 700k = -10%
  assert.equal(metrics.custoTrend, 'down'); // cost below planned (favorable)
  assert.equal(metrics.custoAPagar, 0);
  assert.equal(metrics.receitaAReceber, 0);
  assert.equal(metrics.pendenciasFinanceirasTotal, 0);
  assert.equal(metrics.pendenciasAPagarCount, 0);
  assert.equal(metrics.pendenciasAReceberCount, 0);
  assert.equal(metrics.pendenciasCount, 0);
  assert.equal(metrics.saldoLiquidoPendencias, 0);
  assert.equal(metrics.pendenciasTrend, 'flat'); // all settled
});

test('computePortfolioKpiMetrics computes adverse cost overrun and positive net pending receivables trends', () => {
  const mixedObra: Obra = {
    ...sampleProfitObra,
    id: 'obra-mixed',
    contractValue: 500000,
    lancamentos: [
      {
        id: 'mp-1',
        costCenterId: 'cc-1',
        type: 'custo_previsto',
        date: '2026-01-10',
        description: 'Previsto',
        supplierOrClient: 'Orçamento',
        documentNumber: 'P-1',
        amount: 300000,
        status: 'Previsto',
      },
      {
        id: 'mr-1',
        costCenterId: 'cc-1',
        type: 'custo_realizado',
        date: '2026-02-10',
        description: 'Gasto acima do previsto',
        supplierOrClient: 'Fornecedor A',
        documentNumber: 'NF-1',
        amount: 360000,
        status: 'Pendente',
      },
      {
        id: 'mrec-1',
        costCenterId: null,
        type: 'receita',
        date: '2026-02-15',
        description: 'Medição a receber',
        supplierOrClient: 'Cliente B',
        documentNumber: 'MED-1',
        amount: 450000,
        status: 'Pendente',
      },
    ],
  };

  const metrics = computePortfolioKpiMetrics([mixedObra]);
  // Planned margin: (500k - 300k)/500k = 40%; Realized margin: (500k - 360k)/500k = 28%
  assert.equal(metrics.margemPrevistaPercent, 40);
  assert.equal(metrics.margemRealizadaPercent, 28);
  assert.equal(metrics.margemVariacaoPp, -12);
  assert.equal(metrics.margemTrend, 'down');

  // Realized cost 360k vs 300k planned = +20%
  assert.equal(metrics.custoVariacaoPrevistoPercent, 20);
  assert.equal(metrics.custoTrend, 'up');

  // Pending: 360k to pay + 450k to receive = 810k; net pending = +90k
  assert.equal(metrics.pendenciasFinanceirasTotal, 810000);
  assert.equal(metrics.pendenciasAPagarCount, 1);
  assert.equal(metrics.pendenciasAReceberCount, 1);
  assert.equal(metrics.pendenciasCount, 2);
  assert.equal(metrics.saldoLiquidoPendencias, 90000);
  assert.equal(metrics.pendenciasTrend, 'up');
});

test('manual cash display follows cash reconciliation without counting paid imports twice', async () => {
 const {manualCashRows,obraFromCash}=await import('./cashProjection');
 const {totals}=await import('./financialImport');
 const sample={id:'manual-a',type:'custo_realizado' as const,status:'Pago' as const,costCenterId:null,costCategory:'Encargos',date:'2026-02-20',description:'INSS',supplierOrClient:'Fornecedor',documentNumber:'123',amount:100};
 const obra={...sampleProfitObra,lancamentos:[sample,{...sample,id:'manual-b',documentNumber:'456',amount:200},{...sample,id:'pending',status:'Pendente' as const,amount:300}]};
 const imported=[{id:'a',data_baixa:'2026-02-20',vencimento:null,contraparte:'Fornecedor',titulo_parcela:'',documento:'123',codigo_plano:'',plano_financeiro:'Encargos',credito:0,debito:100,saldo_origem:null,pagina_pdf:null,linha_origem:1}];
 const rows=manualCashRows(obra,imported);
 assert.equal(rows.length,1);
 assert.equal(rows[0].manualId,'manual-b');
 assert.equal(totals([...imported,...rows]).debito,30000);
 assert.equal(obraFromCash(obra,imported).lancamentos.filter(l=>l.type==='custo_realizado').reduce((s,l)=>s+l.amount,0),300);
 assert.equal(obra.lancamentos.length,3);
});

import { financialMovementRows } from './cashProjection';
test('unified movements show seven pending salaries and imported transport without affecting cash', () => {
 const obra:Obra={...sampleProfitObra,lancamentos:Array.from({length:7},(_,i)=>({id:'salary-'+i,type:'custo_realizado',costCenterId:null,costCategory:'Mão de Obra Direta',date:'2026-0'+(i+2)+'-28',description:'Salário líquido',supplierOrClient:'Pedro Joaquim dos Santos',documentNumber:'FPG 26.0'+(i+2),amount:[1832,2189,2189,2189,2257,2189,2189][i],status:'Pendente'}))};
 const imported={data_baixa:'2026-02-19',vencimento:null,contraparte:'PEDRO JOAQUIM DOS SANTOS',titulo_parcela:'',documento:'RE.130710',codigo_plano:'',plano_financeiro:'Transporte de colaboradores',credito:0,debito:122.25,saldo_origem:null,pagina_pdf:null,linha_origem:402};
 const rows=financialMovementRows(obra,[imported]);
 assert.equal(rows.length,8);
 assert.equal(rows.reduce((s,r)=>s+r.debito,0),122.25);
 assert.equal(rows.reduce((s,r)=>s+(r.pendingAmount??0),0),15034);
 assert.equal(new Set(rows.filter(r=>r.manualId).map(r=>r.manualId)).size,7);
 const paid={...obra.lancamentos[0],status:'Pago' as const,amount:122.25,documentNumber:imported.documento};
 const reconciled=financialMovementRows({...obra,lancamentos:[paid]},[imported]);
 assert.equal(reconciled.length,1);
 assert.equal(reconciled[0].manualId,paid.id);
 assert.equal(reconciled[0].debito,122.25);
});

test('retained tax remains a cash movement but is excluded from project expenses, budget and result', async () => {
 const {obraFromCash,isTaxPassThroughRow,financialMovementRows}=await import('./cashProjection');
 const obra:Obra={...sampleProfitObra,id:'obra-17b2805f',code:'PR 2024 273',lancamentos:[]};
 const base={data_baixa:'2026-02-20',vencimento:null,contraparte:'Fornecedor',titulo_parcela:'',documento:'NF.1',codigo_plano:'',plano_financeiro:'Retenção de ISS',credito:0,debito:1959.52,saldo_origem:null,pagina_pdf:null,linha_origem:1};
 const tax={...base,id:'retido',item_orcamento:'IMPOSTO RETIDO',categoria_controladoria:'Impostos e Tributos'};
 const own={...base,id:'darf',documento:'DARF.1',plano_financeiro:'DARF',item_orcamento:'DARF — Impostos de nota fiscal',debito:100};
 const receipt={...base,id:'receita',documento:'MED.1',plano_financeiro:'Medição',credito:5000,debito:0};
 const imported=[tax,own,receipt];
 const projected=obraFromCash(obra,imported);
 assert.equal(isTaxPassThroughRow(obra,tax),true);
 assert.equal(isTaxPassThroughRow(obra,own),false);
 assert.equal(projected.lancamentos.filter(e=>e.type==='custo_realizado').reduce((s,e)=>s+e.amount,0),100);
 assert.equal(projected.lancamentos.filter(e=>e.type==='receita').reduce((s,e)=>s+e.amount,0),5000);
 assert.equal(financialMovementRows(obra,imported).reduce((s,r)=>s+Math.round(Number(r.debito)*100),0),205952);
 const manual={id:'repasse',type:'custo_realizado' as const,status:'Pago' as const,costCenterId:null,costCategory:'IMPOSTO RETIDO',date:base.data_baixa,description:'Retenção de ISS',supplierOrClient:base.contraparte,documentNumber:base.documento,amount:base.debito};
 const withDuplicate={...obra,lancamentos:[manual]};
 assert.equal(obraFromCash(withDuplicate,imported).lancamentos.filter(e=>e.type==='custo_realizado').reduce((s,e)=>s+e.amount,0),100);
 assert.equal(financialMovementRows(withDuplicate,imported).reduce((s,r)=>s+Math.round(Number(r.debito)*100),0),205952);
 assert.equal(imported[0].debito,1959.52);
});


// Regression: the value received is independent of the gross measurement.
test('PR 2024 273 sums actual receipts, including explicit zero and partial payments', async () => {
 const {measurementReceivedAmount,measurementReceivedTotal,paidMeasurementRows,obraFromCash}=await import('./cashProjection');
 const received = [90,180,270,360,450,540,630,720,810];
 const measured = [100,200,300,400,500,600,700,800,900];
 const obra = {...sampleProfitObra,id:'obra-17b2805f',code:'PR 2024 273',lancamentos:[]};
 const rows=received.map((credito,i)=>({id:'receipt-'+i,data_baixa:'2026-02-25',vencimento:null,
  contraparte:'Cliente',titulo_parcela:'',documento:'NF-'+i,codigo_plano:'',plano_financeiro:'Recebimento',
  credito,valor_medicao:measured[i],debito:0,saldo_origem:null,pagina_pdf:null,linha_origem:i}));
 const cash=obraFromCash(obra,rows).lancamentos.filter(e=>e.type==='receita');
 assert.equal(measurementReceivedTotal(cash),4050);
 assert.equal(paidMeasurementRows(obra,rows).reduce((s,r)=>s+Math.round(r.credito*100),0)/100,4050);
 assert.equal(rows.reduce((s,r)=>s+Math.round(r.valor_medicao*100),0)/100,4500);
 assert.equal(measurementReceivedAmount({amount:100,receivedAmount:0,status:'Pago'}),0);
 assert.equal(measurementReceivedAmount({amount:100,receivedAmount:80,status:'Pendente'}),80);
 assert.equal(measurementReceivedAmount({amount:100,status:'Pendente'}),0);
 const manual = {...obra,lancamentos:[{id:'partial',type:'receita' as const,date:'2026-01-01',description:'Medição',costCenterId:null,supplierOrClient:'Cliente',documentNumber:'NF-MANUAL',amount:100,receivedAmount:80,status:'Pendente' as const}]};
 const manualReceipts=paidMeasurementRows(manual,rows).slice(rows.length);
 assert.equal(manualReceipts[0].credito,80);
 assert.equal(manualReceipts[0].valor_medicao,100);
 const expense={...rows[0],id:'expense',credito:0,valor_medicao:null,debito:3000,documento:'COST'};
 const retained={...expense,id:'tax',documento:'ISS',debito:50,item_orcamento:'IMPOSTO RETIDO'};
 const projected=obraFromCash({...obra,contractValue:5000},[...rows,expense,retained]);
 assert.equal(computeObraSummary(projected).resultadoRealizado,1050);
 assert.equal(computePortfolioSummary([projected]).resultadoTotalRealizado,1050);
 assert.equal(computeExpenseReport([projected],{}).resultadoRealizadoTotal,1050);
 assert.equal(Math.round(computeObraSummary(projected).margemRealizadaPercent*100)/100,25.93);
});


test('variable contract accrues measured revenue without a global ceiling; existing fixed contracts are unchanged', () => {
  const obra: Obra = { ...sampleProfitObra, id: 'variable-work', contractValue: 0, contractMode: 'variable' };
  const summary = computeObraSummary(obra);
  assert.equal(summary.receitaContratada, 0);
  assert.equal(summary.receitaMedida, 700000);
  assert.equal(summary.totalRealizado, 630000);
  assert.equal(summary.resultadoRealizado, 70000);
  assert.equal(summary.margemRealizadaPercent, 10);
  assert.equal(computeExpenseReport([obra], {}).resultadoRealizadoTotal, 70000);
  assert.equal(computeExpenseReport([obra], {}).hasVariableContracts, true);
  const mixed = computePortfolioKpiMetrics([sampleProfitObra, obra]);
  assert.equal(mixed.receitaContratada, 1000000);
  assert.equal(mixed.resultadoRealizado, 440000);
  assert.equal(mixed.hasVariableContracts, true);
  assert.equal(computeObraSummary(sampleProfitObra).resultadoRealizado, 370000);
  assert.match(exportObraToCsv(obra), /Por medição/);
});

test('variable contract separates measured and received revenue, and tracks costs even before the first measurement', () => {
  const entries = sampleProfitObra.lancamentos.map(l => l.type === 'receita'
    ? { ...l, status: 'Pendente' as const, receivedAmount: 100000 }
    : l);
  const obra: Obra = { ...sampleProfitObra, contractMode: 'variable', contractValue: 0, lancamentos: entries };
  const report = computeExpenseReport([obra], {});
  assert.equal(report.receitaMedidaTotal, 700000);
  assert.equal(report.receitaRecebidaTotal, 100000);
  assert.equal(report.receitaAReceberTotal, 600000);
  assert.equal(report.resultadoRealizadoTotal, 70000);
  assert.equal(computeObraSummary({...obra, lancamentos: entries.filter(l => l.type !== 'receita')}).resultadoRealizado, -630000);
});

test('quitada com valor recebido menor não vira uma medição em aberto nem altera o bruto', async () => {
  const {resolveReceiptSettlement} = await import('./receiptSettlement');
  const previous = {amount: 362098.46, receivedAmount: 320704.53, status: 'Pendente' as const};
  const paid = resolveReceiptSettlement({measured: previous.amount, previous, requestedStatus:'Pago'});
  assert.deepEqual(paid, {ok:true,receivedAmount:320704.53,status:'Pago'});
  const editing = resolveReceiptSettlement({measured: previous.amount, previous:{...previous,status:'Pago'}, requestedReceived:310000, requestedStatus:'Pago'});
  assert.deepEqual(editing, {ok:true,receivedAmount:310000,status:'Pago'});
  assert.deepEqual(resolveReceiptSettlement({measured: previous.amount, previous:{...previous,status:'Pago'}, requestedStatus:'Pendente'}), {ok:true,receivedAmount:320704.53,status:'Pendente'});
  assert.equal(resolveReceiptSettlement({measured:100,previous:{amount:100,receivedAmount:0,status:'Pendente'},requestedStatus:'Pago'}).ok,false);
  assert.deepEqual(resolveReceiptSettlement({measured:100,requestedReceived:0,requestedStatus:'Pago'}),{ok:true,receivedAmount:0,status:'Pago'});
  const obra: Obra = {...sampleProfitObra, lancamentos:[{id:'receipt-test',type:'receita',costCenterId:null,date:'2026-12-26',description:'Medição',supplierOrClient:'Cliente',documentNumber:'NF-TEST',amount:previous.amount,receivedAmount:previous.receivedAmount,status:'Pago'}]};
  const month = computeMonthlyBillingSeries([obra]).find(point=>point.monthKey==='2026-12')!;
  assert.equal(month.faturamentoPago,320704.53);
  assert.equal(month.faturamentoPendente,0);
  const report = computeExpenseReport([obra],{});
  assert.equal(report.receitaMedidaTotal,362098.46);
  assert.equal(report.receitaRecebidaTotal,320704.53);
  assert.equal(report.receitaAReceberTotal,0);
});

test('dashboard POOL projects gross measurements, actual receipts and fiscal net receivables independently', async () => {
  const {portfolioFinancialView,grossMeasured} = await import('./portfolioFinancialView');
  const obra: Obra = {...sampleProfitObra,id:'obra-659445b8',contractMode:'variable',contractValue:0,lancamentos:[
    {id:'pending-nf',type:'receita',costCenterId:null,date:'2026-12-01',description:'NF',supplierOrClient:'Cliente',documentNumber:'NF.2',amount:200,receivedAmount:0,status:'Pendente'},
  ]};
  const base={obra_id:obra.id,data_baixa:'2026-12-05',vencimento:null,contraparte:'Cliente',titulo_parcela:'',documento:'NF.1',codigo_plano:'',plano_financeiro:'Medição',credito:0,debito:0,saldo_origem:null,pagina_pdf:null,linha_origem:0};
  const rows=[{...base,id:'paid',credito:80,valor_medicao:100},{...base,id:'not-measurement',credito:900},{...base,id:'cost',credito:0,debito:70,plano_financeiro:'Mão de Obra Direta'}];
  const fiscal=[{obra_id:obra.id,nf:'2',valor_liquido:175,competencia:null,emissao:'2026-12-01'}];
  const cash=portfolioFinancialView(obra,rows,fiscal,true);
  const metrics=computePortfolioKpiMetrics([cash]);
  assert.equal(grossMeasured(cash),300);
  assert.equal(metrics.receitaMedida,300);
  assert.equal(metrics.receitaRecebida,980);
  assert.equal(metrics.receitaAReceber,175);
  assert.equal(computeMonthlyBillingSeries([cash]).reduce((sum,p)=>sum+p.faturamentoPendente,0),175);
  assert.equal(metrics.caixaReal,910);
  assert.equal(metrics.budgetedCount,0);
  assert.equal(metrics.estouradosCount,0);
  assert.equal(metrics.semOrcamentoCount,1);
  assert.equal(metrics.saldoOrcamentario,0);
  assert.equal(metrics.percentualExecucaoPrevisto,0);
  assert.equal(getCriticalCostCenters([cash]).length,0);
  const mixed=computePortfolioKpiMetrics([sampleProfitObra,cash]);
  assert.equal(mixed.receitaContratada,1000000);
  assert.equal(mixed.receitaMedidaVariavel,300);
  assert.equal(mixed.custoRealizado,630070);
  assert.equal(mixed.custoComparavel,630000);
  assert.equal(mixed.custoSemOrcamento,70);
  assert.equal(mixed.percentualExecucaoPrevisto,90);
  assert.equal(mixed.saldoOrcamentario,70000);
  const competence=portfolioFinancialView(obra,rows,fiscal,false);
  assert.equal(computeObraSummary(competence).receitaMedida,300);
  assert.equal(computeExpenseReport([competence],{}).receitaRecebidaTotal,980);
  assert.equal(computeExpenseReport([competence],{}).receitaAReceberTotal,175);
});

test('financial year separates invoice competence, due dates and cash settlements', async () => {
  const {portfolioFinancialView}=await import('./portfolioFinancialView');
  const base={...sampleProfitObra,contractMode:'variable' as const,contractValue:0,approvedBudget:undefined,
    lancamentos:[
      {id:'open',type:'receita' as const,costCenterId:null,date:'2026-12-21',competenceDate:'2026-12-01',dueDate:'2027-02-19',description:'NF aberta',supplierOrClient:'Cliente',documentNumber:'59',amount:1000,expectedNetAmount:870,status:'Pendente' as const},
      {id:'posted',type:'receita' as const,costCenterId:null,date:'2026-12-28',competenceDate:'2026-12-01',dueDate:'2027-01-15',settlementDate:'2027-01-15',description:'NF recebida',supplierOrClient:'Cliente',documentNumber:'60',amount:2000,receivedAmount:1750,status:'Pago' as const},
      {id:'expense',type:'custo_realizado' as const,costCenterId:'cc-1',date:'2026-12-20',settlementDate:'2027-01-05',description:'Compra',supplierOrClient:'Fornecedor',documentNumber:'1',amount:250,status:'Pago' as const},
    ]};
  const y26=portfolioFinancialView(base,[],[],true,'2026'), y27=portfolioFinancialView(base,[],[],true,'2027');
  assert.equal(computeExpenseReport([y26],{}).receitaMedidaTotal,3000);
  assert.equal(computeExpenseReport([y26],{}).receitaRecebidaTotal,0);
  assert.equal(computeExpenseReport([y26],{}).pagoTotal,0);
  assert.equal(computeExpenseReport([y26],{}).receitaAReceberTotal,0);
  assert.equal(computeExpenseReport([y27],{}).receitaMedidaTotal,0);
  assert.equal(computeExpenseReport([y27],{}).receitaRecebidaTotal,1750);
  assert.equal(computeExpenseReport([y27],{}).receitaAReceberTotal,870);
  assert.equal(computeExpenseReport([y27],{}).pagoTotal,250);
  assert.equal(computeObraSummary(y27).resultadoRealizado,1500);
  assert.equal(computeObraSummary(y27).centrosEstouradosCount,0);
  assert.equal(computeMonthlyBillingSeries([y27]).length,12);
});

import { belongsToYear } from './financialYear';
import { portfolioFinancialView as annualCash } from './portfolioFinancialView';
test('ano de cadastro seleciona a obra inteira, independente de início e baixa', () => {
  const obra = {...sampleProfitObra, startDate:'2026-01-01', costCenters:[], lancamentos:[]};
  assert.equal(belongsToYear(annualCash(obra,[],[],true,'2026'),'2026'),true);
  assert.equal(belongsToYear(annualCash(obra,[],[],true,'2027'),'2027'),false);
  const receipt = {...sampleProfitObra.lancamentos[0], type:'receita' as const, status:'Pago' as const, amount:125, date:'2026-12-30', settlementDate:'2027-01-03'};
  const view = (year:string) => annualCash({...obra,lancamentos:[receipt]},[],[],true,year);
  assert.equal(belongsToYear(view('2027'),'2027'),false);
  assert.equal(belongsToYear({...obra,registrationYear:2026,startDate:'2025-01-01'},'2026'),true);
  assert.equal(computeObraSummary(view('all')).resultadoRealizado,125);
  assert.equal(computeObraSummary(view('2026')).resultadoRealizado,0);
  assert.equal(computeObraSummary(view('2027')).resultadoRealizado,125);
});

import {report as operationReport,validatePlan,current,production,type Revision} from './operation';
import type {CashRow} from './cashProjection';
const demo:Obra={...sampleProfitObra,id:'obra-659445b8',modality:'hh',contractMode:'variable',contractValue:0,costCenters:[],lancamentos:[]};
const pending={...sampleProfitObra.lancamentos[0],type:'receita' as const,status:'Pendente' as const,id:'demo',documentNumber:'NF.71',date:'2026-11-01',dueDate:'2027-01-01',amount:110,expectedNetAmount:100,receivedAmount:0};
const credit={id:'cr',obra_id:demo.id,documento:'NF.71',data_baixa:'2026-12-01',credito:100,debito:0,plano_financeiro:'Medição',contraparte:'Teste'} as CashRow;
const plan:Revision={obra_id:demo.id,mes:'2026-12-01',componente:'produção',revisao:1,dados:{kind:'hh',unit:'HH',base:150,low:120,high:180,cost:80,note:''}};
test('conciliação de nota líquida preserva bruto e elimina pendência no exercício seguinte',()=>{
 const o={...demo,lancamentos:[pending]};
 const y=annualCash(o,[credit],[],true,'2026');
 assert.equal(computeExpenseReport([y],{}).receitaRecebidaTotal,100);
 assert.equal(computeExpenseReport([y],{}).receitaMedidaTotal,110);
 assert.equal(y.reportingMeasurements?.[0].date,'2026-11-01');
 assert.equal(annualCash(o,[credit],[],true,'2027').reportingPendingReceipts?.length,0);
 assert.equal(pending.receivedAmount,0);
 assert.equal(credit.valor_medicao,undefined);
 assert.equal(annualCash(o,[credit,{...credit,id:'cr2'}],[],true).reportingPendingReceipts?.length,1);
});
test('HH sem teto, com referência e sem estimativa não gera recebimento',()=>{
 for(const ref of [0,500000]){
  const v=annualCash({...demo,contractValue:ref},[],[],true);
  const a=operationReport([v],[]);
  assert.equal(a.k.receitaRecebida,0);assert.equal(a.result,null);assert.equal(a.margin,null);
 }
});
test('baixas parciais, retenção, desembolso parcelado, estorno e previsão sem duplicidade',()=>{
 const o={...demo,lancamentos:[{...pending,dueDate:'2026-12-01',settlementDate:'2026-12-02',receivedAmount:45},
  {...pending,id:'p1',type:'custo_realizado' as const,status:'Pago' as const,amount:20,date:'2026-12-01',receivedAmount:undefined},
  {...pending,id:'p2',type:'custo_realizado' as const,amount:50,dueDate:'2026-12-10',receivedAmount:undefined}]};
 const v=annualCash(o,[{...credit,id:'refund',credito:0,debito:-5}],[],true,'2026');
 const a=operationReport([v],[plan]);
 assert.equal(a.k.receitaRecebida,45);assert.equal(a.k.receitaAReceber,55);
 assert.equal(a.k.custoPago,15);assert.equal(a.k.custoAPagar,50);assert.equal(a.k.caixaReal,30);
 assert.equal(a.incoming,150);assert.equal(a.outgoing,80);assert.equal(a.result,70);
 assert.equal(operationReport([v],[plan],'high').incoming,180);
 assert.equal(operationReport([v],[plan],'low').incoming,120);
});
test('misto, unidades e revisões não somam o histórico nem reutilizam NF',()=>{
 const a={...plan,dados:{...plan.dados,documents:'NF.71'}};
 const b={...plan,componente:'locação',dados:{...plan.dados,kind:'unit' as const,unit:'diária',documents:'71'}};
 const o={...demo,modality:'mixed' as const};
 assert.ok(validatePlan(b,[a],o));assert.equal(validatePlan(b,[],o),'');
 assert.equal(validatePlan(b,[],{...o,modality:'unit'}),'');
 const revised={...a,revisao:2,dados:{...a.dados,base:170}};
 assert.equal(current([revised,a]).length,1);
 assert.equal(operationReport([o],[a,revised,b]).forecastIn,320);
});
test('custo gerencial por HH usa apropriação e não gera saída de caixa',()=>{
 const r={...plan,mes:'2026-11-01',dados:{...plan.dados,documents:'71',allocated:60,executed:10,measured:10,unbillable:0}};
 const o=annualCash({...demo,lancamentos:[pending]},[],[],true);
 assert.equal(production(o,r).unitCost,6);assert.equal(production(o,r).margin,4);
 assert.equal(operationReport([o],[r]).k.custoPago,0);
 assert.equal(production(o,{...r,mes:'2026-12-01'}).avg,null);
});
test('consolidado misto e global respeita recebimentos sem orçamento',()=>{
 const fixed=annualCash({...demo,id:'f',modality:'fixed',contractMode:'fixed',contractValue:5000,lancamentos:[{...pending,receivedAmount:100,status:'Pago'}]},[],[],true);
 const hh=annualCash({...demo,lancamentos:[pending]},[],[],true);
 const a=operationReport([fixed,hh],[plan]);
 assert.equal(a.k.caixaReal,100);assert.equal(a.k.receitaAReceber,100);assert.equal(a.result,null);
});

test('cronograma transfere recebimento para 2027 e respeita revisão sem duplicar',async()=>{
 const {scheduleTargets}=await import('./operation');
 const s={obra_id:demo.id,planned_date:'2026-12-27',planned_revenue:350,planned_cost:100,receipt_days:15,payment_days:0};
 const rows=scheduleTargets([s],[]);
 assert.equal(rows.find(r=>r.mes==='2027-01-01')?.dados.base,350);
 assert.equal(rows.find(r=>r.mes==='2026-12-01')?.dados.cost,100);
 assert.equal(scheduleTargets([s],[plan]).length,1);
});
test('desembolso sem centro ou orçamento fecha no individual, consolidado e movimentações',async()=>{
 const {financialMovementRows}=await import('./cashProjection');
 const o={...demo,lancamentos:[{...pending,status:'Pago' as const,receivedAmount:100}]};
 const rows=[{...credit,documento:'ref',credito:0,debito:55}];
 const v=annualCash(o,rows,[],true);
 assert.equal(computeObraSummary(v).resultadoRealizado,45);
 assert.equal(operationReport([v],[]).k.caixaReal,45);
 assert.equal(financialMovementRows(o,rows).reduce((s,r)=>s+r.credito-r.debito,0),45);
});
test('antecipação sem medição entra uma vez na baixa mesmo com registro manual coincidente',async()=>{
 const {paidMeasurementRows,financialMovementRows}=await import('./cashProjection');
 const advance={...credit,plano_financeiro:'Antecipação',documento:'NF.123',data_baixa:'2026-01-05'};
 const o={...demo,lancamentos:[{...pending,documentNumber:'NF 123',status:'Pago' as const,receivedAmount:100,settlementDate:'2026-01-05',date:'2025-12-01'}]};
 const view=annualCash(o,[advance],[],true,'2026');
 assert.equal(view.lancamentos.filter(e=>e.type==='receita').length,1);
 assert.equal(view.reportingMeasurements?.length,0);
 assert.equal(operationReport([view],[]).k.receitaRecebida,100);
 assert.equal(annualCash(o,[advance],[],true,'2025').lancamentos.length,0);
 assert.equal(paidMeasurementRows(o,[advance]).length,1);
 assert.equal(financialMovementRows(o,[advance]).length,1);
});
test('adiantamento, crédito do cliente e débito do banco são eventos distintos por obra e NF',async()=>{
 const {ADVANCE,REPAYMENT}=await import('./advances');
 const o={...demo,lancamentos:[pending]};
 const bank={...credit,id:'advance',data_baixa:'2026-11-21',categoria_controladoria:ADVANCE,plano_financeiro:'Antecipação Provisoria',codigo_plano:'1.05.03'};
 const principal={...credit,id:'repay',categoria_controladoria:REPAYMENT,credito:0,debito:100,data_baixa:'2027-01-04'};
 const before=annualCash(o,[bank],[],true);
 assert.equal(before.bank?.advanced,10000);
 assert.equal(before.bank?.customers,0);
 assert.equal(before.reportingPendingReceipts?.[0].receivableAmount,100);
 assert.equal(before.reportingMeasurements?.length,1);
 const available=(v:Obra)=>computePortfolioKpiMetrics([v]).caixaReal-v.bank!.reservedChange/100;
 assert.equal(available(before),100);
 const during=annualCash(o,[bank,credit],[],true,'2026');
 assert.equal(available(during),100);
 assert.equal(during.bank?.details[0].reserved,10000);
 assert.equal(during.reportingPendingReceipts?.length,0);
 assert.equal(during.bank?.customers,10000);
 const after=annualCash(o,[bank,credit,principal],[],true);
 assert.equal(available(after),100);
 assert.equal(after.bank?.details[0].remaining,0);
 assert.equal(after.bank?.details[0].reserved,0);
 assert.equal(after.reportingMeasurements?.length,1);
 assert.equal(available(annualCash(o,[bank,credit,principal],[],true,'2027')),0);
 assert.equal(annualCash(o,[bank,credit,{...principal,debito:30}],[],true).bank?.details[0].reserved,7000);
 assert.equal(annualCash(o,[bank,credit,{...principal,documento:'NF.999'}],[],true).bank?.details[0].remaining,10000);
 assert.equal(annualCash(o,[bank,credit,{...principal,categoria_controladoria:'Juros'}],[],true).bank?.details[0].remaining,10000);
 const manual={...pending,receivedAmount:100,status:'Pago' as const,settlementDate:credit.data_baixa};
 const paid=annualCash({...o,lancamentos:[manual]},[bank],[],true);
 assert.equal(paid.bank?.customers,10000);
 assert.equal(available(paid),100);
});

import {measuredCash,receiptShare} from './measuredCash';

test('por medição usa o caixa de cada obra, inclusive adiantamento, estorno e mês sem recebimento',()=>{
  const entry=sampleProfitObra.lancamentos[0];
  const obra={...sampleProfitObra,contractMode:'variable' as const,financialBasis:'cash' as const,
    lancamentos:[
      {...entry,type:'receita' as const,date:'2025-12-20',status:'Pago' as const,amount:200,costCategory:'Adiantamento de Empreitada Global'},
      {...entry,type:'receita' as const,date:'2026-02-05',status:'Pendente' as const,amount:500},
      ...[123.45,-20.25,40].map((amount,i)=>({...entry,type:'custo_realizado' as const,date:'2026-02-01',amount,status:'Pago' as const,costCategory:i===2?'Transporte':'Salários'}))
    ]};
  const all=measuredCash(obra)!;
  assert.equal(all.received,20000);
  assert.equal(all.spent,14320);
  assert.deepEqual(all.series.map(m=>m.spent),[0,0,14320]);
  assert.equal(receiptShare(all.rows[0].spent,all.received),'51,60%');
  assert.equal(receiptShare(all.spent,all.received),'71,60%');
  const month=measuredCash(obra,{monthFrom:'2026-02',category:'Salários'})!;
  assert.equal(month.spent,10320);
  assert.equal(receiptShare(month.spent,month.received),'—');
  assert.equal(measuredCash(obra,{obraId:'outra-obra'}),null);
  assert.equal(measuredCash({...obra,contractMode:'fixed'}),null);
});

import {resolveCashCostNature} from './cashProjection';
test('apenas a SV05 direciona fretes para Mobilização',()=>{
  const sv={...sampleProfitObra,id:'obra-17b2805f',code:'PR 2024 273'};
  const pool={...sampleProfitObra,id:'obra-659445b8',code:'PR 2016 154'};
  for(const name of ['Fretes e Carretos','Frete e Carreto']){
    assert.equal(resolveCashCostNature(sv,name,'2.01.03.02'),'Mobilização');
    assert.equal(resolveCashCostNature(pool,name,'2.01.03.02'),name);
    assert.equal(resolveCashCostNature({...sv,id:'outra'},name),name);
  }
  assert.equal(resolveCashCostNature(sv,'Transporte de Pessoal','2.01.03.07'),'Transporte de Pessoal');
});


test('provisão de impostos fica visível como reserva, sem desembolso ou custo a pagar', async () => {
 const {obraFromCash,financialMovementRows}=await import('./cashProjection');
 const {portfolioFinancialView}=await import('./portfolioFinancialView');
 const provision={...sampleProfitObra.lancamentos[0],id:'reserve-tax-test',type:'custo_realizado' as const,date:'2026-01-31',competenceDate:'2026-01-31',supplierOrClient:'Provisão de Impostos',description:'Provisão de impostos — Encargos sobre férias e 13º',documentNumber:'PROV. IMPOSTOS / FPG 26.01 / MOD / GER',amount:100,status:'Pago' as const};
 for(const status of ['Pago','Pendente'] as const) {
  const obra={...sampleProfitObra,lancamentos:[{...provision,status}]};
  assert.equal(obraFromCash(obra,[]).lancamentos.length,0);
  const rows=financialMovementRows(obra,[]);
  assert.equal(rows.length,1);
  assert.equal(rows[0].debito,0);
  assert.equal(rows[0].pendingAmount,undefined);
  assert.equal(rows[0].reservedAmount,100);
  assert.equal(rows[0].status,'Reservado');
  assert.equal(portfolioFinancialView(obra,[],[],true).reportingPendingCosts?.length,0);
 }
});


test('SV05 não recria baixas gerenciais excluídas de férias e 13º e mantém pagamento original', async () => {
 const {obraFromCash,financialMovementRows}=await import('./cashProjection');
 const {portfolioFinancialView}=await import('./portfolioFinancialView');
 const base={...sampleProfitObra.lancamentos[0],type:'custo_realizado' as const,costCategory:'Mão de Obra Direta',date:'2026-12-17',settlementDate:'2026-12-17',description:'Férias',supplierOrClient:'Funcionário',status:'Pago' as const};
 const obra={...sampleProfitObra,id:'obra-17b2805f',lancamentos:[
  {...base,id:'quit-fpg-f-test',documentNumber:'FPG 26.01 / F / GER',amount:100},
  {...base,id:'legitimo',documentNumber:'RECIBO-01',amount:50},
 ]};
 assert.equal(obraFromCash(obra,[]).lancamentos.reduce((n,e)=>n+e.amount,0),50);
 assert.equal(financialMovementRows(obra,[]).reduce((n,e)=>n+e.debito,0),50);
 assert.equal(portfolioFinancialView(obra,[],[],true).lancamentos.length,1);
});

test('reserva separa os encargos e libera apenas a parcela documentada, preservando o registro',async()=>{
 const {reserveAmounts,validReserveBreakdown}=await import('./encargoReserve');
 const {financialMovementRows,obraFromCash}=await import('./cashProjection');
 const reserveBreakdown={vacationCents:6000,bonusCents:4000,bonusReleasedOn:'2026-12-30',bonusReference:'Guia conferida'};
 assert.equal(validReserveBreakdown(reserveBreakdown,100),true);
 assert.equal(validReserveBreakdown({...reserveBreakdown,bonusReference:''},100),false);
 assert.equal(reserveAmounts({amount:100,reserveBreakdown},'2026-11-30').remaining,10000);
 assert.equal(reserveAmounts({amount:100,reserveBreakdown}).remaining,6000);
 const provision={...sampleProfitObra.lancamentos[0],id:'reserve',type:'custo_realizado' as const,status:'Reservado' as const,description:'Encargos',amount:100,reserveBreakdown};
 const obra={...sampleProfitObra,lancamentos:[provision]};
 assert.equal(obraFromCash(obra,[]).lancamentos.length,0);
 assert.equal(financialMovementRows(obra,[])[0].reservedAmount,60);
 assert.equal(financialMovementRows(obra,[])[0].debito,0);
});
