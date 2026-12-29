import type { AuthUser, Obra } from '../types/construction';
import { computePortfolioSummary } from './finance';

export const BACKUP_SCHEMA_VERSION = '1.0';
export const BACKUP_APPLICATION_NAME = 'Controladoria Projetele';

export interface BackupAccountMetadata {
  id: string;
  name: string;
  email: string;
  provider: AuthUser['provider'];
}

export interface BackupSummaryMetadata {
  obrasCount: number;
  costCentersCount: number;
  lancamentosCount: number;
  customCategoriesCount: number;
  receitaTotalContratada: number;
  custoTotalPrevisto: number;
  custoTotalRealizado: number;
  resultadoTotalRealizado: number;
}

export interface SystemBackupPayload {
  schemaVersion: string;
  application: string;
  exportedAt: string;
  account: BackupAccountMetadata | null;
  summary: BackupSummaryMetadata;
  customCategories: string[];
  obras: Obra[];
}

export interface BuildSystemBackupParams {
  obras: Obra[];
  customCategories?: string[];
  user?: Pick<AuthUser, 'id' | 'name' | 'email' | 'provider'> | null;
  exportedAt?: Date | string;
}

function cloneObraForBackup(obra: Obra): Obra {
  return {
    id: obra.id,
    code: obra.code,
    name: obra.name,
    ...(obra.scope !== undefined ? { scope: obra.scope } : {}),
    client: obra.client,
    location: obra.location,
    manager: obra.manager,
    status: obra.status,
    registrationYear: obra.registrationYear,
    startDate: obra.startDate,
    endDate: obra.endDate,
    contractValue: Number(obra.contractValue) || 0,
    ...(obra.contractMode === 'variable' ? { contractMode: 'variable' as const } : {}),
    ...(obra.approvedBudget && { approvedBudget: { ...obra.approvedBudget } }),
    costCenters: (obra.costCenters ?? []).map((cc) => ({
      id: cc.id,
      code: cc.code,
      name: cc.name,
      category: cc.category,
      plannedBudget: Number(cc.plannedBudget) || 0,
      ...(cc.monthlyTargets
        ? {
            monthlyTargets: Object.fromEntries(
              Object.entries(cc.monthlyTargets).map(([k, v]) => [k, Number(v) || 0])
            ),
          }
        : {}),
    })),
    lancamentos: (obra.lancamentos ?? []).map((entry) => ({
      id: entry.id,
      costCenterId: entry.costCenterId,
      ...(entry.costCategory !== undefined ? { costCategory: entry.costCategory } : {}),
      type: entry.type,
      date: entry.date,
      description: entry.description,
      ...(entry.unit !== undefined ? { unit: entry.unit } : {}),
      ...(entry.quantity !== undefined ? { quantity: Number(entry.quantity) } : {}),
      ...(entry.unitPrice !== undefined ? { unitPrice: Number(entry.unitPrice) } : {}),
      supplierOrClient: entry.supplierOrClient,
      documentNumber: entry.documentNumber,
      amount: Number(entry.amount) || 0,
      status: entry.status,
      ...(entry.receivedAmount !== undefined && { receivedAmount: Number(entry.receivedAmount) }),
    })),
  };
}

function normalizeCategoriesForBackup(categories: string[] = []): string[] {
  const unique = new Map<string, string>();
  for (const raw of categories) {
    const trimmed = String(raw ?? '').trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (!unique.has(key)) {
      unique.set(key, trimmed);
    }
  }
  return Array.from(unique.values()).sort((a, b) => a.localeCompare(b, 'pt-BR'));
}

function sanitizeAccountForBackup(
  user?: Pick<AuthUser, 'id' | 'name' | 'email' | 'provider'> | null
): BackupAccountMetadata | null {
  if (!user) return null;
  return {
    id: String(user.id ?? ''),
    name: String(user.name ?? ''),
    email: String(user.email ?? ''),
    provider: user.provider === 'local' ? 'local' : 'supabase',
  };
}

function resolveExportDate(input?: Date | string): Date {
  if (input instanceof Date && !Number.isNaN(input.getTime())) {
    return input;
  }
  if (typeof input === 'string') {
    const parsed = new Date(input);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed;
    }
  }
  return new Date();
}

export function buildSystemBackupPayload(
  params: BuildSystemBackupParams
): SystemBackupPayload {
  const exportDate = resolveExportDate(params.exportedAt);
  const clonedObras = (params.obras ?? []).map(cloneObraForBackup);
  const normalizedCategories = normalizeCategoriesForBackup(params.customCategories);
  const portfolio = computePortfolioSummary(clonedObras);

  const costCentersCount = clonedObras.reduce(
    (sum, obra) => sum + obra.costCenters.length,
    0
  );
  const lancamentosCount = clonedObras.reduce(
    (sum, obra) => sum + obra.lancamentos.length,
    0
  );

  return {
    schemaVersion: BACKUP_SCHEMA_VERSION,
    application: BACKUP_APPLICATION_NAME,
    exportedAt: exportDate.toISOString(),
    account: sanitizeAccountForBackup(params.user),
    summary: {
      obrasCount: clonedObras.length,
      costCentersCount,
      lancamentosCount,
      customCategoriesCount: normalizedCategories.length,
      receitaTotalContratada: portfolio.receitaTotalContratada,
      custoTotalPrevisto: portfolio.custoTotalPrevisto,
      custoTotalRealizado: portfolio.custoTotalRealizado,
      resultadoTotalRealizado: portfolio.resultadoTotalRealizado,
    },
    customCategories: normalizedCategories,
    obras: clonedObras,
  };
}

export function serializeSystemBackupJson(payload: SystemBackupPayload): string {
  return JSON.stringify(payload, null, 2);
}

export function buildBackupFilename(dateInput?: Date | string): string {
  const date = resolveExportDate(dateInput);
  const yyyy = date.getUTCFullYear();
  const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(date.getUTCDate()).padStart(2, '0');
  const hh = String(date.getUTCHours()).padStart(2, '0');
  const min = String(date.getUTCMinutes()).padStart(2, '0');
  return `controladoria-projetele-backup-${yyyy}-${mm}-${dd}_${hh}-${min}.json`;
}

export function formatBackupSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1).replace('.', ',')} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2).replace('.', ',')} MB`;
}

export interface ExportSystemBackupResult {
  filename: string;
  payload: SystemBackupPayload;
  json: string;
  bytes: number;
}

export function exportSystemBackupToJson(
  params: BuildSystemBackupParams
): ExportSystemBackupResult {
  const payload = buildSystemBackupPayload(params);
  const json = serializeSystemBackupJson(payload);
  const filename = buildBackupFilename(payload.exportedAt);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const bytes = blob.size;

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);

  return {
    filename,
    payload,
    json,
    bytes,
  };
}

