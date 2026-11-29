import type { AuthUser, Obra } from '../types/construction';
import { computePortfolioSummary } from './finance';

export const BACKUP_SCHEMA_VERSION = 1;

export interface SystemBackupUserMetadata {
  id: string;
  name: string;
  email: string;
  provider: AuthUser['provider'];
}

export interface SystemBackupSummary {
  totalObras: number;
  totalCostCenters: number;
  totalLancamentos: number;
  savedCustomCategoriesCount: number;
  mergedCustomCategoriesCount: number;
  receitaTotalContratada: number;
  receitaTotalMedida: number;
  custoTotalPrevisto: number;
  custoTotalRealizado: number;
  resultadoTotalRealizado: number;
}

export interface SystemBackupPayload {
  schemaVersion: number;
  application: string;
  exportedAt: string;
  user: SystemBackupUserMetadata | null;
  summary: SystemBackupSummary;
  customCategories: {
    saved: string[];
    merged: string[];
  };
  obras: Obra[];
}

export interface BuildSystemBackupOptions {
  obras: Obra[];
  savedCustomCategories?: string[];
  mergedCustomCategories?: string[];
  user?: AuthUser | null;
  exportedAt?: string;
}

export interface ExportBackupResult {
  filename: string;
  payload: SystemBackupPayload;
  byteSize: number;
}

function cloneObraForBackup(obra: Obra): Obra {
  return {
    ...obra,
    costCenters: obra.costCenters.map((cc) => ({
      ...cc,
      monthlyTargets: cc.monthlyTargets ? { ...cc.monthlyTargets } : undefined,
    })),
    lancamentos: obra.lancamentos.map((entry) => ({
      ...entry,
    })),
  };
}

export function buildBackupFilename(exportedAt?: string): string {
  const parsed = exportedAt ? new Date(exportedAt) : new Date();
  const safeDate = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  const stamp = safeDate
    .toISOString()
    .slice(0, 19)
    .replace('T', '_')
    .replace(/:/g, '-');
  return `controladoria-projetele-backup-${stamp}.json`;
}

export function buildSystemBackupPayload(
  options: BuildSystemBackupOptions
): SystemBackupPayload {
  const exportedAt = options.exportedAt ?? new Date().toISOString();
  const clonedObras = options.obras.map(cloneObraForBackup);
  const savedCustom = [...(options.savedCustomCategories ?? [])];
  const mergedCustom = [...(options.mergedCustomCategories ?? [])];

  const portfolio = computePortfolioSummary(clonedObras);
  const totalCostCenters = clonedObras.reduce(
    (sum, obra) => sum + obra.costCenters.length,
    0
  );
  const totalLancamentos = clonedObras.reduce(
    (sum, obra) => sum + obra.lancamentos.length,
    0
  );

  const safeUser: SystemBackupUserMetadata | null = options.user
    ? {
        id: String(options.user.id),
        name: String(options.user.name),
        email: String(options.user.email),
        provider: options.user.provider,
      }
    : null;

  return {
    schemaVersion: BACKUP_SCHEMA_VERSION,
    application: 'Controladoria Projetele',
    exportedAt,
    user: safeUser,
    summary: {
      totalObras: portfolio.totalObras,
      totalCostCenters,
      totalLancamentos,
      savedCustomCategoriesCount: savedCustom.length,
      mergedCustomCategoriesCount: mergedCustom.length,
      receitaTotalContratada: portfolio.receitaTotalContratada,
      receitaTotalMedida: portfolio.receitaTotalMedida,
      custoTotalPrevisto: portfolio.custoTotalPrevisto,
      custoTotalRealizado: portfolio.custoTotalRealizado,
      resultadoTotalRealizado: portfolio.resultadoTotalRealizado,
    },
    customCategories: {
      saved: savedCustom,
      merged: mergedCustom,
    },
    obras: clonedObras,
  };
}

export function serializeSystemBackup(payload: SystemBackupPayload): string {
  return JSON.stringify(payload, null, 2);
}

export function formatBackupByteSize(byteSize: number): string {
  if (!Number.isFinite(byteSize) || byteSize <= 0) return '0 B';
  if (byteSize < 1024) return `${byteSize} B`;
  const kb = byteSize / 1024;
  if (kb < 1024) return `${kb.toFixed(1).replace('.', ',')} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(2).replace('.', ',')} MB`;
}

export function downloadSystemBackupJson(
  options: BuildSystemBackupOptions
): ExportBackupResult {
  const exportedAt = options.exportedAt ?? new Date().toISOString();
  const payload = buildSystemBackupPayload({ ...options, exportedAt });
  const jsonContent = serializeSystemBackup(payload);
  const filename = buildBackupFilename(exportedAt);
  const blob = new Blob([jsonContent], {
    type: 'application/json;charset=utf-8',
  });

  if (typeof document !== 'undefined' && typeof URL.createObjectURL === 'function') {
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = filename;
    link.rel = 'noopener noreferrer';
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => {
      URL.revokeObjectURL(objectUrl);
    }, 1000);
  }

  return {
    filename,
    payload,
    byteSize: blob.size,
  };
}
