import test from 'node:test';
import assert from 'node:assert/strict';
import type { Obra } from '../types/construction';
import {
  buildConsolidatedPdfReportModel,
  buildExecutiveObraPdf,
  buildObraReportWorkbook,
  prepareObraReport,
  computeMonthlyLaborComposition,
  buildObraPdfReportModel,
  computeFittedImageBox,
  normalizePdfText,
  sanitizePdfFilename,
} from './pdfReport';

const sampleObra: Obra = {
  id: 'obra-pdf-1',
  code: 'OBR-2026/01',
  name: 'Construção Sistema SVO5 – Mina Cuiabá',
  scope: 'Terraplenagem, fundações, estruturas metálicas e comissionamento.',
  client: 'Mineradora Vale Norte S/A',
  location: 'Cuiabá, MT',
  manager: 'Eng. Carlos Mendes',
  status: 'Em Andamento',
  startDate: '2026-01-01',
  endDate: '2026-06-30',
  contractValue: 8082040.06,
  costCenters: [
    {
      id: 'cc-unico',
      code: 'PR 2024 273',
      name: 'Contratação Construção Sistema SVO5',
      category: 'Infraestrutura',
      plannedBudget: 0,
    },
  ],
  lancamentos: [
    {
      id: 'p-1',
      costCenterId: 'cc-unico',
      costCategory: 'Salários',
      type: 'custo_previsto',
      date: '2026-01-15',
      description: 'Previsão folha de obra Q1',
      unit: 'mês',
      quantity: 3,
      unitPrice: 249015.88,
      supplierOrClient: 'Orçamento Base',
      documentNumber: 'PREV-001',
      amount: 747047.64,
      status: 'Previsto',
    },
    {
      id: 'p-2',
      costCenterId: 'cc-unico',
      costCategory: 'Estruturas Metálicas',
      type: 'custo_previsto',
      date: '2026-02-10',
      description: 'Estrutura metálica galpão',
      unit: 't',
      quantity: 120,
      unitPrice: 12500,
      supplierOrClient: 'Siderúrgica Centro',
      documentNumber: 'PREV-002',
      amount: 1500000,
      status: 'Previsto',
    },
    {
      id: 'r-1',
      costCenterId: 'cc-unico',
      costCategory: 'Salários',
      type: 'custo_realizado',
      date: '2026-02-28',
      description: 'Folha de pagamento fevereiro',
      unit: 'mês',
      quantity: 1,
      unitPrice: 240000,
      supplierOrClient: 'Equipe Própria',
      documentNumber: 'FP-02/26',
      amount: 240000,
      status: 'Pago',
    },
    {
      id: 'r-2',
      costCenterId: 'cc-unico',
      costCategory: 'Estruturas Metálicas',
      type: 'custo_realizado',
      date: '2026-03-18',
      description: 'Lote 1 perfis estruturais',
      unit: 't',
      quantity: 40,
      unitPrice: 12800,
      supplierOrClient: 'Siderúrgica Centro',
      documentNumber: 'NF-9081',
      amount: 512000,
      status: 'Pendente',
    },
    {
      id: 'rec-1',
      costCenterId: null,
      type: 'receita',
      date: '2026-03-25',
      description: 'Medição 01 — Mobilização e Fundações',
      supplierOrClient: 'Mineradora Vale Norte S/A',
      documentNumber: 'MED-01',
      amount: 1200000,
      status: 'Pago',
    },
  ],
};

test('sanitizePdfFilename removes accents, unsafe punctuation, and preserves .pdf suffix', () => {
  assert.equal(
    sanitizePdfFilename('OBR-2026/01 Relatório Executivo · São Paulo'),
    'obr-2026-01-relatorio-executivo-sao-paulo.pdf'
  );
  assert.equal(sanitizePdfFilename('   ///   ', 'fallback-doc'), 'fallback-doc.pdf');
});

test('normalizePdfText converts non-WinAnsi symbols to safe PDF equivalents', () => {
  assert.equal(
    normalizePdfText('Apuração (Contrato \u2212 Gasto) \u2014 Previsto \u2265 0\u2026'),
    'Apuração (Contrato - Gasto) - Previsto >= 0...'
  );
  assert.equal(normalizePdfText(null), '');
});

test('computeFittedImageBox preserves aspect ratio within bounding box', () => {
  const wide = computeFittedImageBox(1000, 400, 180, 78);
  assert.equal(wide.width, 180);
  assert.equal(wide.height, 72);

  const tall = computeFittedImageBox(300, 300, 180, 75);
  assert.equal(tall.width, 75);
  assert.equal(tall.height, 75);
});

test('buildObraPdfReportModel keeps Valor Global do Contrato invariant and computes Previsto, Gasto, Apuração, and Ledger cleanly', () => {
  const emittedAt = new Date(2026, 2, 30, 14, 5);
  const model = buildObraPdfReportModel(sampleObra, [], emittedAt);

  assert.equal(model.filename, 'obr-2026-01-relatorio-executivo.pdf');
  assert.equal(model.emittedAtLabel, '30/03/2026 às 14:05');

  // Contract never increases when planned or realized costs are added
  assert.equal(model.totals.receitaContratada, 8082040.06);
  assert.equal(model.totals.totalPrevisto, 2247047.64); // 747047.64 + 1500000
  assert.equal(model.totals.totalRealizado, 752000); // 240000 + 512000
  assert.equal(model.totals.desvioOrcamentario, 1495047.64); // 2247047.64 - 752000
  assert.equal(model.totals.resultadoRealizado, 7330040.06); // 8082040.06 - 752000
  assert.equal(model.totals.receitaRecebida, 1200000);
  assert.equal(model.totals.totalPago, 240000);
  assert.equal(model.totals.totalPendente, 512000);
  assert.equal(model.totals.saldoCaixaReal, 960000); // 1200000 - 240000

  assert.equal(model.kpis.length, 4);
  assert.equal(model.kpis[0].label, 'Valor Global do Contrato');
  assert.match(model.kpis[0].value, /8\.082\.040,06/);
  assert.match(model.kpis[1].value, /2\.247\.047,64/);
  assert.match(model.kpis[2].value, /752\.000,00/);
  assert.equal(model.statusResultado, 'lucro');

  assert.equal(model.costCenters.length, 1);
  assert.equal(model.costCenters[0].code, 'PR 2024 273');
  assert.equal(model.costCenters[0].situacao, 'no_orcamento');

  // Categories should include active categories with non-zero previsto or realizado
  const categoryNames = model.categories.map((c) => c.category);
  assert.ok(categoryNames.includes('Salários'));
  assert.ok(categoryNames.includes('Estruturas Metálicas'));

  // Ledger rows sorted chronologically descending (latest date first)
  assert.equal(model.ledgerRows.length, 5);
  assert.equal(model.ledgerRows[0].dateBR, '25/03/2026');
  assert.equal(model.ledgerRows[0].type, 'receita');
  assert.equal(model.ledgerRows[0].previstoFormatted, '-');
  assert.match(model.ledgerRows[0].realizadoOrReceitaFormatted, /^\+R\$/);

  // Timeline points exist for chart & evolution consistency
  assert.ok(model.timeline.length >= 6);
});

test('buildObraPdfReportModel handles empty obra without cost centers or entries', () => {
  const emptyObra: Obra = {
    id: 'empty-1',
    code: 'OBR-EMPTY',
    name: 'Obra Inicial',
    client: '',
    location: '',
    manager: '',
    status: 'Planejamento',
    startDate: '2026-04-01',
    endDate: '2026-04-30',
    contractValue: 500000,
    costCenters: [],
    lancamentos: [],
  };

  const model = buildObraPdfReportModel(emptyObra);
  assert.equal(model.totals.totalPrevisto, 0);
  assert.equal(model.totals.totalRealizado, 0);
  assert.equal(model.totals.resultadoRealizado, 500000);
  assert.equal(model.costCenters.length, 0);
  assert.equal(model.ledgerRows.length, 0);
  assert.equal(model.client, 'Não informado');
});

test('buildConsolidatedPdfReportModel aggregates multi-obra KPIs and supplier ABC ranking', () => {
  const secondObra: Obra = {
    ...sampleObra,
    id: 'obra-pdf-2',
    code: 'OBR-2026/02',
    name: 'Ampliação Subestação Norte',
    contractValue: 1000000,
    costCenters: [
      {
        id: 'cc-2',
        code: 'CC-SUB',
        name: 'Subestação',
        category: 'Instalações',
        plannedBudget: 0,
      },
    ],
    lancamentos: [
      {
        id: 's-1',
        costCenterId: 'cc-2',
        costCategory: 'Instalações',
        type: 'custo_realizado',
        date: '2026-03-20',
        description: 'Transformador 500kVA',
        supplierOrClient: 'EletroPower Ltda',
        documentNumber: 'NF-301',
        amount: 600000,
        status: 'Pago',
      },
    ],
  };

  const consolidated = buildConsolidatedPdfReportModel(
    [sampleObra, secondObra],
    {},
    [],
    'Todas as Obras (2)'
  );

  assert.equal(consolidated.filename, 'relatorio-consolidado-obras.pdf');
  assert.equal(consolidated.obraRows.length, 2);
  assert.equal(consolidated.report.receitaContratadaTotal, 9082040.06);
  assert.equal(consolidated.report.realizadoTotal, 1352000); // 752000 + 600000
  // EletroPower Ltda (600k) > Siderúrgica Centro (512k) > Equipe Própria (240k)
  assert.equal(consolidated.supplierRows[0].supplier, 'EletroPower Ltda');
  assert.equal(consolidated.supplierRows[1].supplier, 'Siderúrgica Centro');
});

test('executive PDF has a visual overview, measurements page and landscape budget; counts every signed cash movement in the selected period', async () => {
  const payment = {
    id: 'base', obra_id: sampleObra.id, data_baixa: '2026-04-02', vencimento: null,
    contraparte: 'Fornecedor', titulo_parcela: '', documento: '', codigo_plano: '01',
    plano_financeiro: 'Equipamentos', credito: 0, debito: 100, saldo_origem: null,
    pagina_pdf: null, linha_origem: 1,
  };
  const obra = { ...sampleObra, lancamentos: sampleObra.lancamentos.filter(row => row.type === 'custo_previsto') };
  const report = prepareObraReport(obra, [
    ...Array.from({ length: 100 }, (_, index) => ({ ...payment, id: String(index), linha_origem: index })),
    { ...payment, id: 'reversal', debito: -50 },
    { ...payment, id: 'receipt', credito: 500, valor_medicao: 600, debito: 0 },
    { ...payment, id: 'outside', data_baixa: '2026-05-01' },
  ], [], '2026-04-01', '2026-04-30');
  assert.equal(report.imported.length, 102);
  assert.equal(report.budget, 2247047.64);
  assert.equal(report.paid, 9950);
  assert.equal(report.received, 500);
  assert.equal(report.measurements[0]?.measured, 600);
  assert.equal(report.measurements[0]?.status, 'Já paga');
  // The dashboard supplies the visible budget separately from the monthly series.
  const pdf = buildExecutiveObraPdf(report, [], [], {
    layout:'dashboard',
    rows:[['01/04/2026','Previsto',obra.code,'Equipamentos','1 un','2.247.047,64','9.950,00','—','—','Dentro da verba']],
    subtotal:['Subtotal','','','','','2.247.047,64','9.950,00','—','—',''],
  });
  assert.equal(pdf.getNumberOfPages(), 4);
  pdf.setPage(1);
  assert.ok(pdf.internal.pageSize.getHeight() > pdf.internal.pageSize.getWidth());
  pdf.setPage(2);
  assert.ok(pdf.internal.pageSize.getHeight() > pdf.internal.pageSize.getWidth());
  // The executive card must never present a gross measurement as money paid.
  const pageTwo = (pdf.internal as unknown as { pages: string[][] }).pages[2].join('\n');
  assert.ok(pageTwo.includes('Recebimentos'));
  assert.ok(pageTwo.includes('500,00'));
  assert.ok(!pageTwo.includes('Medições pagas - valor bruto'));
  pdf.setPage(4);
  assert.ok((pdf.internal as unknown as { pages: string[][] }).pages[4].join(' ').includes('Equipamentos'));
  assert.ok(pdf.internal.pageSize.getWidth() > pdf.internal.pageSize.getHeight());
  const workbook = await buildObraReportWorkbook(report);
  const sheet = workbook.getWorksheet('Medições')!;
  assert.equal(sheet.getCell('G2').value, null);
  assert.equal(sheet.getCell('I2').value, 100);
  const ledger = workbook.getWorksheet('Lançamentos')!;
  assert.equal(ledger.rowCount, report.imported.length + report.manual.length + 1);
  assert.ok(ledger.getColumn(6).values.includes(-50));
  assert.deepEqual(workbook.worksheets.map(sheet => sheet.name), ['Lançamentos', 'Medições', 'Orçamento por natureza']);
  assert.ok((await workbook.xlsx.writeBuffer()).byteLength > 0);
});


test('executive report for PR 2024 273 uses the received amount, not the gross measurement', () => {
 const obra = {...sampleObra,id:'obra-17b2805f',code:'PR 2024 273',lancamentos:[]};
 const report=prepareObraReport(obra,[{
  id:'receipt',obra_id:obra.id,data_baixa:'2026-01-26',vencimento:null,contraparte:'Cliente',
  titulo_parcela:'',documento:'NF.TEST',codigo_plano:'',plano_financeiro:'Recebimento',
  credito:900,valor_medicao:1000,debito:0,saldo_origem:null,pagina_pdf:null,linha_origem:1
 }]);
 assert.equal(report.received,900);
 assert.equal(report.measurements[0].measured,1000);
 assert.equal(report.measurements[0].received,900);
});


test('relatório mantém encargos provisionados por competência e natureza fora do desembolso', async () => {
 const obra:Obra={...sampleObra,id:'obra-17b2805f',code:'PR 2024 273',lancamentos:[
  {id:'provisao-mod',type:'custo_realizado',date:'2026-01-31',competenceDate:'2026-01-31',status:'Pago',costCenterId:'cc-unico',costCategory:'Mão de Obra Direta',description:'Provisão de impostos — Encargos sobre férias e 13º',documentNumber:'PROV. IMPOSTOS / FPG 26.01 / MOD / GER',supplierOrClient:'Provisão de Impostos',amount:100},
  {id:'provisao-moi',type:'custo_realizado',date:'2026-02-28',competenceDate:'2026-02-28',status:'Pendente',costCenterId:'cc-unico',costCategory:'Mão de Obra Indireta',description:'Provisão de impostos — Encargos sobre férias e 13º',documentNumber:'PROV. IMPOSTOS / FPG 26.02 / MOI / GER',supplierOrClient:'Provisão de Impostos',amount:200},
  {id:'real',type:'custo_realizado',date:'2026-03-01',settlementDate:'2026-03-01',status:'Pago',costCenterId:'cc-unico',costCategory:'Mão de Obra Direta',description:'Férias',documentNumber:'FER-01',supplierOrClient:'Funcionário',amount:50},
 ]};
 const report=prepareObraReport(obra,[],[],'','','all');
 assert.equal(report.paid,50);
 assert.equal(report.taxProvisions.length,2);
 assert.equal(report.manual.length,1);
 const {groups}=computeMonthlyLaborComposition(report,[]);
 assert.equal(groups[0].total.taxCents,10000);
 assert.equal(groups[0].total.spentCents,5000);
 assert.equal(groups[1].total.taxCents,20000);
 assert.equal(groups[1].total.spentCents,0);
 assert.equal(groups[0].rows.find(r=>r.month==='2026-01')?.taxCents,10000);
 assert.equal(groups[1].rows.find(r=>r.month==='2026-02')?.taxCents,20000);
 const workbook=await buildObraReportWorkbook(report);
 const reserve=workbook.getWorksheet('Provisões de impostos')!;
 assert.equal(reserve.rowCount,3);
 assert.equal(reserve.getCell('D2').value,100);
 assert.equal(reserve.getCell('D3').value,200);
 assert.equal(reserve.getCell('I2').value,0);
 assert.equal(reserve.getCell('I3').value,0);
 assert.equal(workbook.getWorksheet('Lançamentos')?.rowCount,2);
});
