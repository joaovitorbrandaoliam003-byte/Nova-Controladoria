import React, { useMemo, useState } from 'react';
import { AuditHistory } from './AuditHistory';
import { Check, DatabaseBackup, Download, Edit3, Plus, SlidersHorizontal, Trash2, X } from 'lucide-react';
import {
  COST_CATEGORIES,
  COST_CATEGORY_GROUPS,
  type AuthUser,
  type Obra,
} from '../types/construction';
import { normalizeCategoryName } from '../utils/customCategories';
import { exportSystemBackupToJson, formatBackupSize } from '../utils/backup';

interface SettingsViewProps {
  obras: Obra[];
  user?: AuthUser | null;
  savedCustomCategories: string[];
  mergedCustomCategories: string[];
  onAddCustomCategory: (name: string) => void;
  onRenameCustomCategory: (oldName: string, newName: string) => void;
  onRemoveCustomCategory: (name: string) => void;
  onBackToPortfolio: () => void;
}

export function SettingsView({
  obras,
  user,
  savedCustomCategories,
  mergedCustomCategories,
  onAddCustomCategory,
  onRenameCustomCategory,
  onRemoveCustomCategory,
  onBackToPortfolio,
}: SettingsViewProps) {
  const [newCategory, setNewCategory] = useState('');
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [backupFeedback, setBackupFeedback] = useState('');
  const [backupError, setBackupError] = useState('');
  const [editingTarget, setEditingTarget] = useState<string | null>(null);
  const [editingValue, setEditingValue] = useState('');

  const backupCounts = useMemo(() => {
    let costCenters = 0;
    let lancamentos = 0;
    for (const obra of obras) {
      costCenters += obra.costCenters.length;
      lancamentos += obra.lancamentos.length;
    }
    return {
      obras: obras.length,
      costCenters,
      lancamentos,
      customCategories: mergedCustomCategories.length,
    };
  }, [obras, mergedCustomCategories]);

  const handleExportJsonBackup = () => {
    setBackupError('');
    setBackupFeedback('');
    try {
      const result = exportSystemBackupToJson({
        obras,
        customCategories: mergedCustomCategories,
        user,
      });
      setBackupFeedback(
        `Backup gerado com sucesso: ${result.filename} (${formatBackupSize(result.bytes)}).`
      );
    } catch (err) {
      setBackupError(
        err instanceof Error
          ? err.message
          : 'Não foi possível gerar o arquivo de backup JSON.'
      );
    }
  };

  const usageStats = useMemo(() => {
    const map = new Map<string, { ccCount: number; entryCount: number }>();
    const bump = (cat: string, field: 'ccCount' | 'entryCount') => {
      const key = cat.trim();
      if (!key) return;
      const cur = map.get(key) ?? { ccCount: 0, entryCount: 0 };
      cur[field] += 1;
      map.set(key, cur);
    };
    for (const obra of obras) {
      for (const cc of obra.costCenters) {
        bump(cc.category, 'ccCount');
      }
      for (const l of obra.lancamentos) {
        if (l.type === 'receita') continue;
        if (l.costCategory) {
          bump(l.costCategory, 'entryCount');
        }
      }
    }
    return map;
  }, [obras]);

  const savedSet = useMemo(
    () => new Set(savedCustomCategories.map((c) => c.toLowerCase())),
    [savedCustomCategories]
  );

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setFeedback('');
    const cleaned = normalizeCategoryName(newCategory);
    if (!cleaned) {
      setError('Informe o nome da categoria de custo.');
      return;
    }
    const allLower = new Set(
      [...COST_CATEGORIES, ...mergedCustomCategories].map((c) => c.toLowerCase())
    );
    if (allLower.has(cleaned.toLowerCase())) {
      setError('Esta categoria de custo já existe no catálogo ou nas personalizadas.');
      return;
    }
    onAddCustomCategory(cleaned);
    setNewCategory('');
    setFeedback(`Categoria "${cleaned}" adicionada e disponível nos centros de custo e lançamentos.`);
  };

  const handleStartEdit = (name: string) => {
    setError('');
    setFeedback('');
    setEditingTarget(name);
    setEditingValue(name);
  };

  const handleSaveRename = (oldName: string) => {
    setError('');
    setFeedback('');
    const cleaned = normalizeCategoryName(editingValue);
    if (!cleaned) {
      setError('O nome da categoria não pode ficar vazio.');
      return;
    }
    const conflicting = [...COST_CATEGORIES, ...mergedCustomCategories].some(
      (c) =>
        c.toLowerCase() === cleaned.toLowerCase() &&
        c.toLowerCase() !== oldName.toLowerCase()
    );
    if (conflicting) {
      setError('Já existe outra categoria com este nome.');
      return;
    }
    onRenameCustomCategory(oldName, cleaned);
    setEditingTarget(null);
    setEditingValue('');
    setFeedback(`Categoria atualizada para "${cleaned}".`);
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <section className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-blue-700">
            <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Parametrização Financeira</span>
          </div>
          <h1 className="mt-1 text-2xl sm:text-[26px] font-bold tracking-tight text-slate-950 text-balance">
            Configurações do Sistema
          </h1>
          <p className="mt-1 text-sm text-slate-600 max-w-2xl">
            Defina categorias de custo personalizadas para os centros de custo, lançamentos,
            filtros e relatórios gerenciais.
          </p>
        </div>

        <button
          type="button"
          onClick={onBackToPortfolio}
          className="self-start sm:self-auto inline-flex h-9 items-center rounded-lg border border-slate-200/90 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
        >
          Voltar à Visão Geral
        </button>
      </section>
      <AuditHistory obras={obras} />


      {/* Local JSON Backup Section */}
      <section
        aria-label="Backup local dos dados em JSON"
        className="rounded-xl surface-card overflow-hidden"
      >
        <div className="border-b border-slate-200/80 px-6 py-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="h-9 w-9 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-700 shrink-0">
              <DatabaseBackup className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Backup Local dos Dados (JSON)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 max-w-2xl">
                Exporte um arquivo JSON completo contendo suas obras, centros de custo, lançamentos
                financeiros, metas mensais e categorias personalizadas (sem tokens ou senhas).
              </p>
            </div>
          </div>

          <button
            type="button"
            data-testid="settings-backup-json-btn"
            onClick={handleExportJsonBackup}
            className="self-start sm:self-auto inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 text-xs font-semibold text-white hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            Exportar Backup (JSON)
          </button>
        </div>

        <div className="p-6 space-y-4">
          <dl className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div className="rounded-lg border border-slate-200/80 bg-slate-50/70 px-4 py-3">
              <dt className="text-xs text-slate-500">Obras</dt>
              <dd className="mt-1 font-mono text-lg font-bold text-slate-900 tabular-nums">
                {backupCounts.obras}
              </dd>
            </div>
            <div className="rounded-lg border border-slate-200/80 bg-slate-50/70 px-4 py-3">
              <dt className="text-xs text-slate-500">Centros de Custo</dt>
              <dd className="mt-1 font-mono text-lg font-bold text-slate-900 tabular-nums">
                {backupCounts.costCenters}
              </dd>
            </div>
            <div className="rounded-lg border border-slate-200/80 bg-slate-50/70 px-4 py-3">
              <dt className="text-xs text-slate-500">Lançamentos</dt>
              <dd className="mt-1 font-mono text-lg font-bold text-slate-900 tabular-nums">
                {backupCounts.lancamentos}
              </dd>
            </div>
            <div className="rounded-lg border border-slate-200/80 bg-slate-50/70 px-4 py-3">
              <dt className="text-xs text-slate-500">Categorias Personalizadas</dt>
              <dd className="mt-1 font-mono text-lg font-bold text-slate-900 tabular-nums">
                {backupCounts.customCategories}
              </dd>
            </div>
          </dl>

          {backupError && (
            <div
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-800"
            >
              {backupError}
            </div>
          )}

          {backupFeedback && (
            <div
              role="status"
              data-testid="settings-backup-json-status"
              className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800"
            >
              {backupFeedback}
            </div>
          )}
        </div>
      </section>

      {/* Parameterized Custom Categories Section */}
      <section
        aria-label="Categorias de custo personalizadas"
        className="rounded-xl surface-card overflow-hidden"
      >
        <div className="border-b border-slate-200/80 px-6 py-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Categorias de Custo Personalizadas
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Adicione categorias próprias da sua empresa para padronizar centros de custo e lançamentos.
            </p>
          </div>
          <span className="font-mono text-xs text-slate-500 tabular-nums shrink-0">
            {mergedCustomCategories.length}{' '}
            {mergedCustomCategories.length === 1 ? 'categoria personalizada' : 'categorias personalizadas'}
          </span>
        </div>

        <div className="p-6 space-y-5">
          <form onSubmit={handleAdd} className="flex flex-col sm:flex-row gap-3">
            <div className="flex-1">
              <label htmlFor="new-custom-category" className="sr-only">
                Nova Categoria de Custo
              </label>
              <input
                id="new-custom-category"
                type="text"
                maxLength={60}
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                placeholder="Ex: Climatização / HVAC, SPDA, Paisagismo Corporativo, Subcontratação..."
                className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
              />
            </div>
            <button
              type="submit"
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-blue-700 px-4 text-xs font-semibold text-white hover:bg-blue-800 shadow-[0_1px_2px_rgba(29,78,216,0.28)] transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" />
              Adicionar Categoria
            </button>
          </form>

          {error && (
            <div
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-800"
            >
              {error}
            </div>
          )}

          {feedback && (
            <div
              role="status"
              className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800"
            >
              {feedback}
            </div>
          )}

          {mergedCustomCategories.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50/70 px-6 py-8 text-center">
              <p className="text-sm font-medium text-slate-800">
                Nenhuma categoria personalizada cadastrada ainda
              </p>
              <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto">
                Cadastre categorias acima ou crie diretamente no modal de Centro de Custo para
                refletir sua estrutura de contas.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto border border-slate-200/80 rounded-lg">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-600">
                    <th className="py-2.5 pl-4 pr-3">Categoria de Custo</th>
                    <th className="py-2.5 px-3">Origem</th>
                    <th className="py-2.5 px-3 text-right">Centros de Custo</th>
                    <th className="py-2.5 px-3 text-right">Lançamentos</th>
                    <th className="py-2.5 pl-3 pr-4 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {mergedCustomCategories.map((cat) => {
                    const stats = usageStats.get(cat) ?? { ccCount: 0, entryCount: 0 };
                    const isSaved = savedSet.has(cat.toLowerCase());
                    const isEditing = editingTarget === cat;

                    return (
                      <tr key={cat} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3 pl-4 pr-3 font-medium text-slate-900">
                          {isEditing ? (
                            <div className="flex items-center gap-2">
                              <input
                                type="text"
                                maxLength={60}
                                value={editingValue}
                                onChange={(e) => setEditingValue(e.target.value)}
                                className="h-9 w-full max-w-xs rounded-md border border-blue-400 bg-white px-2.5 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
                                autoFocus
                              />
                              <button
                                type="button"
                                onClick={() => handleSaveRename(cat)}
                                aria-label={`Salvar novo nome para ${cat}`}
                                className="rounded-md bg-blue-700 p-2 text-white hover:bg-blue-800"
                              >
                                <Check className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingTarget(null);
                                  setEditingValue('');
                                }}
                                aria-label="Cancelar edição"
                                className="rounded-md border border-slate-200 p-2 text-slate-500 hover:bg-slate-100"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          ) : (
                            cat
                          )}
                        </td>
                        <td className="py-3 px-3 text-xs text-slate-500">
                          {isSaved ? 'Parametrizada' : 'Em uso nas obras'}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-xs tabular-nums text-slate-700">
                          {stats.ccCount}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-xs tabular-nums text-slate-700">
                          {stats.entryCount}
                        </td>
                        <td className="py-3 pl-3 pr-4 text-right">
                          <div className="inline-flex items-center gap-1">
                            {isSaved && !isEditing && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleStartEdit(cat)}
                                  aria-label={`Renomear categoria ${cat}`}
                                  className="rounded-md p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition-colors"
                                >
                                  <Edit3 className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setError('');
                                    onRemoveCustomCategory(cat);
                                    setFeedback(`Categoria "${cat}" removida da lista parametrizada.`);
                                  }}
                                  aria-label={`Remover categoria ${cat}`}
                                  className="rounded-md p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-700 transition-colors"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </>
                            )}
                            {!isSaved && (
                              <button
                                type="button"
                                onClick={() => {
                                  onAddCustomCategory(cat);
                                  setFeedback(`Categoria "${cat}" fixada na lista parametrizada.`);
                                }}
                                className="text-xs font-medium text-blue-700 hover:underline whitespace-nowrap"
                              >
                                Fixar na lista
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {/* Built-in Standard Cost Categories Reference */}
      <section
        aria-label="Catálogo padrão de categorias de custo"
        className="rounded-xl surface-card overflow-hidden"
      >
        <div className="border-b border-slate-200/80 px-6 py-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Catálogo Padrão de Naturezas e Categorias de Custo
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Categorias nativas disponíveis automaticamente em todos os centros de custo e lançamentos.
            </p>
          </div>
          <span className="font-mono text-xs text-slate-500 tabular-nums shrink-0">
            {COST_CATEGORIES.length} categorias padrão
          </span>
        </div>

        <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-6">
          {COST_CATEGORY_GROUPS.map((group) => (
            <div
              key={group.label}
              className="border-b border-slate-100 pb-4 last:border-b-0 md:border-b-0 md:pb-0"
            >
              <h3 className="text-xs font-semibold text-slate-700 mb-2.5">
                {group.label}
              </h3>
              <ul className="divide-y divide-slate-100 border-t border-slate-100">
                {group.items.map((item) => {
                  const stats = usageStats.get(item);
                  const totalUses = (stats?.ccCount ?? 0) + (stats?.entryCount ?? 0);
                  return (
                    <li
                      key={item}
                      className="py-2 flex items-center justify-between gap-3 text-xs"
                    >
                      <span className="text-slate-800">{item}</span>
                      <span className="font-mono text-[11px] tabular-nums text-slate-500 shrink-0">
                        {totalUses > 0
                          ? `${stats?.ccCount ?? 0} CC · ${stats?.entryCount ?? 0} lanç.`
                          : '—'}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
