import test from 'node:test';
import assert from 'node:assert/strict';
import type { AuthUser, Obra } from '../types/construction';
import {
  BACKUP_APPLICATION_NAME,
  BACKUP_SCHEMA_VERSION,
  buildBackupFilename,
  buildSystemBackupPayload,
  formatBackupSize,
  serializeSystemBackupJson,
} from './backup';

const SAMPLE_OBRAS: Obra[] = [
  {
    id: 'obra-1',
    code: 'OBR-001',
    name: 'Residencial Horizonte',
    scope: 'Torre residencial de 8 pavimentos',
    client: 'Construtora Horizonte Ltda',
    location: 'São Paulo, SP',
    manager: 'Eng. Marcos Silva',
    status: 'Em Andamento',
    startDate: '2026-01-10',
    endDate: '2026-12-20',
    contractValue: 500000,
    costCenters: [
      {
        id: 'cc-1',
        code: 'CC-01',
        name: 'Obra Residencial Horizonte',
        category: 'Estrutura',
        plannedBudget: 100000,
        monthlyTargets: { '2026-02': 50000 },
      },
    ],
    lancamentos: [
      {
        id: 'l-1',
        costCenterId: 'cc-1',
        costCategory: 'Concreto, Aço e Formas',
        type: 'custo_previsto',
        date: '2026-02-01',
        description: 'Previsão de aço CA-50',
        unit: 'kg',
        quantity: 2000,
        unitPrice: 7.5,
        supplierOrClient: 'Aços Brasil',
        documentNumber: 'PREV-01',
        amount: 15000,
        status: 'Previsto',
      },
      {
        id: 'l-2',
        costCenterId: 'cc-1',
        costCategory: 'Concreto, Aço e Formas',
        type: 'custo_realizado',
        date: '2026-02-10',
        description: 'Compra de concreto usinado FCK 30',
        unit: 'm³',
        quantity: 100,
        unitPrice: 450,
        supplierOrClient: 'Concreteira Central',
        documentNumber: 'NF-1022',
        amount: 45000,
        status: 'Pago',
      },
      {
        id: 'l-3',
        costCenterId: null,
        type: 'receita',
        date: '2026-02-28',
        description: 'Medição 01 — Fundação',
        supplierOrClient: 'Construtora Horizonte Ltda',
        documentNumber: 'MED-01',
        amount: 120000,
        status: 'Pago',
      },
    ],
  },
];

test('buildSystemBackupPayload builds complete versioned backup with accurate totals', () => {
  const userWithExtraSecrets = {
    id: 'user-uuid-123',
    name: 'Ana Controladora',
    email: 'ana@empresa.com.br',
    provider: 'supabase' as const,
    accessToken: 'secret-jwt-should-not-leak',
    passwordHash: 'should-not-leak',
  } as unknown as AuthUser;

  const payload = buildSystemBackupPayload({
    obras: SAMPLE_OBRAS,
    customCategories: ['SPDA', 'Climatização / HVAC', 'spda', '  '],
    user: userWithExtraSecrets,
    exportedAt: '2026-11-28T15:30:00.000Z',
  });

  assert.equal(payload.schemaVersion, BACKUP_SCHEMA_VERSION);
  assert.equal(payload.application, BACKUP_APPLICATION_NAME);
  assert.equal(payload.exportedAt, '2026-11-28T15:30:00.000Z');
  assert.deepEqual(payload.account, {
    id: 'user-uuid-123',
    name: 'Ana Controladora',
    email: 'ana@empresa.com.br',
    provider: 'supabase',
  });
  assert.deepEqual(payload.customCategories, ['Climatização / HVAC', 'SPDA']);
  assert.deepEqual(payload.summary, {
    obrasCount: 1,
    costCentersCount: 1,
    lancamentosCount: 3,
    customCategoriesCount: 2,
    receitaTotalContratada: 500000,
    custoTotalPrevisto: 15000,
    custoTotalRealizado: 45000,
    resultadoTotalRealizado: 455000,
  });

  const json = serializeSystemBackupJson(payload);
  assert.equal(json.includes('secret-jwt-should-not-leak'), false);
  assert.equal(json.includes('passwordHash'), false);

  const parsed = JSON.parse(json) as typeof payload;
  assert.equal(parsed.obras.length, 1);
  assert.equal(parsed.obras[0].costCenters[0].monthlyTargets?.['2026-02'], 50000);
  assert.equal(parsed.obras[0].lancamentos.length, 3);

  // Mutating source obra must not alter cloned backup payload
  SAMPLE_OBRAS[0].name = 'Alterada';
  assert.equal(payload.obras[0].name, 'Residencial Horizonte');
});

test('buildBackupFilename produces sanitized deterministic filename', () => {
  const filename = buildBackupFilename('2026-11-28T09:05:00.000Z');
  assert.equal(filename, 'controladoria-projetele-backup-2026-11-28_09-05.json');
  assert.match(filename, /^[a-z0-9._-]+\.json$/);
});

test('formatBackupSize formats bytes, KB, and MB in pt-BR', () => {
  assert.equal(formatBackupSize(512), '512 B');
  assert.equal(formatBackupSize(2048), '2,0 KB');
  assert.equal(formatBackupSize(2 * 1024 * 1024), '2,00 MB');
});
