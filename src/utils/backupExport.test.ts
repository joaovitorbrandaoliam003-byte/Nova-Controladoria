import test from 'node:test';
import assert from 'node:assert/strict';
import type { AuthUser, Obra } from '../types/construction';
import {
  BACKUP_SCHEMA_VERSION,
  buildBackupFilename,
  buildSystemBackupPayload,
  formatBackupByteSize,
  serializeSystemBackup,
} from './backupExport';

const sampleObras: Obra[] = [
  {
    id: 'obra-1',
    code: 'OBR-001',
    name: 'Residencial Horizonte',
    scope: 'Torre A e área de lazer',
    client: 'Construtora Horizonte Ltda',
    location: 'São Paulo - SP',
    manager: 'Ana Paula',
    status: 'Em Andamento',
    startDate: '2026-01-10',
    endDate: '2026-12-20',
    contractValue: 1500000,
    costCenters: [
      {
        id: 'cc-1',
        code: 'CC-01',
        name: 'Estrutura e Fundação',
        category: 'Estrutura',
        plannedBudget: 400000,
        monthlyTargets: { '2026-02': 120000 },
      },
    ],
    lancamentos: [
      {
        id: 'l-prev-1',
        costCenterId: 'cc-1',
        costCategory: 'Concreto, Aço e Formas',
        type: 'custo_previsto',
        date: '2026-02-01',
        description: 'Orçamento previsto de estrutura',
        supplierOrClient: 'Orçamento Base',
        documentNumber: 'PREV-01',
        amount: 400000,
        status: 'Previsto',
      },
      {
        id: 'l-1',
        costCenterId: 'cc-1',
        costCategory: 'Concreto, Aço e Formas',
        type: 'custo_realizado',
        date: '2026-02-15',
        description: 'Concreto usinado FCK 30',
        unit: 'm³',
        quantity: 40,
        unitPrice: 550,
        supplierOrClient: 'Concreteira Sul',
        documentNumber: 'NF-1029',
        amount: 22000,
        status: 'Pago',
      },
      {
        id: 'l-2',
        costCenterId: null,
        type: 'receita',
        date: '2026-02-28',
        description: 'Medição 01',
        supplierOrClient: 'Construtora Horizonte Ltda',
        documentNumber: 'MED-01',
        amount: 250000,
        status: 'Pago',
      },
    ],
  },
];

test('buildBackupFilename creates deterministic ISO-based filename', () => {
  const filename = buildBackupFilename('2026-11-28T15:30:45.123Z');
  assert.equal(filename, 'controladoria-projetele-backup-2026-11-28_15-30-45.json');
});

test('buildSystemBackupPayload computes summary totals and sanitizes user metadata', () => {
  const userWithExtra = {
    id: 'user-uuid-123',
    email: 'eng@exemplo.com',
    name: 'Carlos Silva',
    provider: 'supabase',
    accessToken: 'secret-should-not-appear',
  } as AuthUser & { accessToken: string };

  const payload = buildSystemBackupPayload({
    obras: sampleObras,
    savedCustomCategories: ['Climatização'],
    mergedCustomCategories: ['Climatização', 'SPDA'],
    user: userWithExtra,
    exportedAt: '2026-11-28T15:30:45.000Z',
  });

  assert.equal(payload.schemaVersion, BACKUP_SCHEMA_VERSION);
  assert.equal(payload.application, 'Controladoria Projetele');
  assert.equal(payload.exportedAt, '2026-11-28T15:30:45.000Z');
  assert.deepEqual(payload.user, {
    id: 'user-uuid-123',
    name: 'Carlos Silva',
    email: 'eng@exemplo.com',
    provider: 'supabase',
  });
  assert.equal('accessToken' in (payload.user as unknown as Record<string, unknown>), false);

  assert.equal(payload.summary.totalObras, 1);
  assert.equal(payload.summary.totalCostCenters, 1);
  assert.equal(payload.summary.totalLancamentos, 3);
  assert.equal(payload.summary.savedCustomCategoriesCount, 1);
  assert.equal(payload.summary.mergedCustomCategoriesCount, 2);
  assert.equal(payload.summary.receitaTotalContratada, 1500000);
  assert.equal(payload.summary.receitaTotalMedida, 250000);
  assert.equal(payload.summary.custoTotalPrevisto, 400000);
  assert.equal(payload.summary.custoTotalRealizado, 22000);
  assert.equal(payload.summary.resultadoTotalRealizado, 1478000);

  assert.deepEqual(payload.customCategories.saved, ['Climatização']);
  assert.deepEqual(payload.customCategories.merged, ['Climatização', 'SPDA']);
});

test('buildSystemBackupPayload deep-clones obras and supports empty state', () => {
  const payload = buildSystemBackupPayload({
    obras: sampleObras,
    exportedAt: '2026-11-28T12:00:00.000Z',
  });

  payload.obras[0].name = 'Alterado';
  payload.obras[0].costCenters[0].name = 'CC Alterado';
  payload.obras[0].lancamentos[0].amount = 999;

  assert.equal(sampleObras[0].name, 'Residencial Horizonte');
  assert.equal(sampleObras[0].costCenters[0].name, 'Estrutura e Fundação');
  assert.equal(sampleObras[0].lancamentos[0].amount, 400000);

  const emptyPayload = buildSystemBackupPayload({
    obras: [],
    user: null,
    exportedAt: '2026-11-28T12:00:00.000Z',
  });
  assert.equal(emptyPayload.user, null);
  assert.equal(emptyPayload.summary.totalObras, 0);
  assert.equal(emptyPayload.summary.totalCostCenters, 0);
  assert.equal(emptyPayload.summary.totalLancamentos, 0);
  assert.deepEqual(emptyPayload.obras, []);
});

test('serializeSystemBackup outputs valid formatted JSON', () => {
  const payload = buildSystemBackupPayload({
    obras: sampleObras,
    savedCustomCategories: ['Automação'],
    mergedCustomCategories: ['Automação'],
    exportedAt: '2026-11-28T15:30:45.000Z',
  });

  const json = serializeSystemBackup(payload);
  const reparsed = JSON.parse(json);
  assert.equal(reparsed.schemaVersion, 1);
  assert.equal(reparsed.obras[0].code, 'OBR-001');
  assert.equal(reparsed.obras[0].lancamentos.length, 3);
});

test('formatBackupByteSize formats bytes, KB, and MB in pt-BR', () => {
  assert.equal(formatBackupByteSize(0), '0 B');
  assert.equal(formatBackupByteSize(512), '512 B');
  assert.equal(formatBackupByteSize(2048), '2,0 KB');
  assert.equal(formatBackupByteSize(1048576), '1,00 MB');
});
