import test from 'node:test';
import assert from 'node:assert/strict';
import type { Lancamento } from '../types/construction';
import { diagnoseCosts, suggestedInvestigation } from './costIntelligence.ts';

const entry = (id: string, costCategory: string | undefined, amount: number, extra: Partial<Lancamento> = {}): Lancamento => ({
  id, costCategory, amount, costCenterId: null, type: 'custo_realizado', date: '2026-05-01',
  description: 'Despesa', supplierOrClient: 'Fornecedor A', documentNumber: 'NF 1', status: 'Pago', ...extra,
});

test('preserva orçamento, soma líquido em centavos e distingue excesso de gasto sem verba', () => {
  const budgets = [{ category: 'Equipamentos', previsto: 1000 }, { category: 'Insumo', previsto: 100 }, { category: 'Fabricação', previsto: 500 }];
  const entries = [entry('1', 'Equipamentos', 1250.12), entry('2', 'Equipamentos', -50.12), entry('3', 'Insumo', 85),
    entry('4', 'Fretes', 50), entry('5', 'IMPOSTO RETIDO', 12), entry('6', 'Equipamentos', 80, { type: 'receita' }),
    entry('7', 'Equipamentos', 1000, { type: 'custo_previsto' })];
  const before = JSON.stringify({ budgets, entries });
  const actual = diagnoseCosts(budgets, entries, []);
  assert.equal(actual.totalBudgetCents, 160000);
  assert.equal(actual.totalSpentCents, 133500);
  assert.equal(actual.overrunCents, 20000);
  assert.equal(actual.unbudgetedCents, 5000);
  assert.equal(actual.watchCount, 1);
  assert.equal(actual.rows[0].category, 'Equipamentos');
  assert.equal(actual.rows[0].reversalsCents, -5012);
  assert.equal(JSON.stringify({ budgets, entries }), before);
});

test('segmenta contrapartes, estornos, meses e provisões sem arredondamento acumulado', () => {
  const result = diagnoseCosts([{ category: 'MOD', previsto: 1 }], [
    entry('1', undefined, 0.1, { costCenterId: 'a', supplierOrClient: 'EMPRESA', date: '2026-01-20' }),
    entry('provision-fpg:1:ferias', 'MOD', 0.2, { supplierOrClient: 'Empresa', date: '2026-02-01', status: 'Pendente' }),
    entry('3', 'MOD', -0.05, { supplierOrClient: 'EMPRESA', date: '2026-02-01' }),
  ], [{ id: 'a', category: 'MOD', code: '1', name: 'Centro', plannedBudget: 0 }]);
  assert.equal(result.totalSpentCents, 25);
  const row = result.rows[0];
  assert.equal(row.counterparts.length, 1);
  assert.equal(row.counterparts[0].cents, 25);
  assert.equal(row.months[1].cents, 15);
  assert.equal(row.entries[0].provision, true);
});

test('não classifica estorno isolado como gasto sem orçamento', () => {
  const result = diagnoseCosts([], [entry('1', 'Equipamentos', -10)], []);
  assert.equal(result.rows[0].risk, 'within');
  assert.equal(result.unbudgetedCount, 0);
  assert.ok(suggestedInvestigation('Equipamentos', 'unbudgeted').includes('sem criar verba'));
});

test('reproduz totais da auditoria de referência da obra sem confundir com economia', () => {
  const data: [string, number, number][] = [
    ['Equipamentos',1009912.53,1212730.21], ['Ferramentas',17392.84,76820.63], ['Veiculo',126999.60,185570.08],
    ['Terceiros',269257.30,321239.15], ['Insumo',37398.95,66934.27],
    ['Fretes e Carretos',0,28052.96], ['Investimento',0,32833.86], ['Segurança e Medicina do Trabalho',0,13366.85],
    ['Outros',0,684], ['Encargos',0,90.83], ['Demais itens',6621078.83,3737305.63],
  ];
  const result = diagnoseCosts(data.map(([category,previsto]) => ({category,previsto})),
    data.map(([category,,spent],i) => entry(String(i),category,spent)), []);
  assert.equal(result.overrunCents, 40233312);
  assert.equal(result.totalBudgetCents, 808204005);
  assert.equal(result.totalSpentCents, 567562847);
  assert.equal(result.unbudgetedCents, 7502850);
  assert.equal(result.overrunCount, 5);
  assert.equal(result.unbudgetedCount, 5);
});
