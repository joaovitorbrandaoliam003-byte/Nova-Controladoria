import React, { useMemo, useState } from 'react';
import { BarChart2, Search, ArrowUpRight } from 'lucide-react';
import {
  COST_CATEGORY_GROUPS,
  collectCustomCostCategories,
  type LancamentoType,
  type Obra,
} from '../types/construction';
import { formatCurrency, formatDateBR, formatQuantity } from '../utils/finance';

interface GlobalLedgerViewProps {
  obras: Obra[];
  customCategories?: string[];
  onSelectObra: (obraId: string) => void;
  onViewReports?: () => void;
}

export function GlobalLedgerView({
  obras,
  customCategories: savedCustomCategories = [],
  onSelectObra,
  onViewReports,
}: GlobalLedgerViewProps) {
  const [obraFilter, setObraFilter] = useState<string>('todas');
  const [categoryFilter, setCategoryFilter] = useState<string>('todas');
  const [typeFilter, setTypeFilter] = useState<'todos' | LancamentoType>('todos');
  const [search, setSearch] = useState('');

  const customCategories = useMemo(() => {
    const merged = new Set([
      ...savedCustomCategories,
      ...collectCustomCostCategories(obras),
    ]);
    return Array.from(merged).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [obras, savedCustomCategories]);

  const flatEntries = useMemo(() => {
    const rows = obras.flatMap((obra) => {
      const ccMap = new Map(obra.costCenters.map((cc) => [cc.id, cc]));
      return obra.lancamentos.map((entry) => {
        const cc = entry.costCenterId ? ccMap.get(entry.costCenterId) : undefined;
        return {
          obraId: obra.id,
          obraCode: obra.code,
          obraName: obra.name,
          ccLabel: cc ? `${cc.code} — ${cc.name}` : 'Receita / Medição',
          categoryLabel:
            entry.type === 'receita'
              ? 'Receita / Medição'
              : entry.costCategory || cc?.category || 'Geral',
          entry,
        };
      });
    });
    return rows.sort((a, b) => b.entry.date.localeCompare(a.entry.date));
  }, [obras]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return flatEntries.filter((row) => {
      if (obraFilter !== 'todas' && row.obraId !== obraFilter) return false;
      if (categoryFilter !== 'todas' && row.categoryLabel !== categoryFilter) return false;
      if (typeFilter !== 'todos' && row.entry.type !== typeFilter) return false;
      if (!q) return true;
      return (
        row.entry.description.toLowerCase().includes(q) ||
        row.entry.supplierOrClient.toLowerCase().includes(q) ||
        row.entry.documentNumber.toLowerCase().includes(q) ||
        (row.entry.unit ? row.entry.unit.toLowerCase().includes(q) : false) ||
        row.obraName.toLowerCase().includes(q) ||
        row.ccLabel.toLowerCase().includes(q) ||
        row.categoryLabel.toLowerCase().includes(q)
      );
    });
  }, [flatEntries, obraFilter, categoryFilter, typeFilter, search]);

  const totalCustosRealizados = useMemo(
    () =>
      filtered
        .filter((r) => r.entry.type === 'custo_realizado')
        .reduce((acc, r) => acc + r.entry.amount, 0),
    [filtered]
  );

  const totalCustosPrevistos = useMemo(
    () =>
      filtered
        .filter((r) => r.entry.type === 'custo_previsto')
        .reduce((acc, r) => acc + r.entry.amount, 0),
    [filtered]
  );

  const totalReceitas = useMemo(
    () =>
      filtered
        .filter((r) => r.entry.type === 'receita')
        .reduce((acc, r) => acc + r.entry.amount, 0),
    [filtered]
  );

  return (
    <div className="space-y-8">
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
        <div className="rounded-xl surface-card-interactive p-5 sm:p-6">
          <p className="text-xs font-semibold text-slate-600">Lançamentos Filtrados</p>
          <p className="mt-2.5 text-2xl font-bold font-mono tabular-nums tracking-tight text-slate-950">
            {filtered.length}
          </p>
        </div>
        <div className="rounded-xl surface-card-interactive p-5 sm:p-6">
          <p className="text-xs font-semibold text-slate-600">Valor Previsto (Lançado)</p>
          <p className="mt-2.5 text-2xl font-bold font-mono tabular-nums tracking-tight text-blue-700">
            {formatCurrency(totalCustosPrevistos)}
          </p>
        </div>
        <div className="rounded-xl surface-card-interactive p-5 sm:p-6">
          <p className="text-xs font-semibold text-slate-600">Valor Gasto</p>
          <p className="mt-2.5 text-2xl font-bold font-mono tabular-nums tracking-tight text-slate-950">
            {formatCurrency(totalCustosRealizados)}
          </p>
        </div>
        <div className="rounded-xl surface-card-interactive p-5 sm:p-6">
          <p className="text-xs font-semibold text-slate-600">Total Receitas / Medições</p>
          <p className="mt-2.5 text-2xl font-bold font-mono tabular-nums tracking-tight text-emerald-700">
            {formatCurrency(totalReceitas)}
          </p>
        </div>
      </div>

      <section className="rounded-xl surface-card overflow-hidden">
        <div className="border-b border-slate-200 px-6 py-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Livro Razão de Obras e Centros de Custo
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Histórico consolidado de todas as movimentações financeiras vinculadas ao centro de custo único de cada obra.
              </p>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              {onViewReports && (
                <button
                  type="button"
                  onClick={onViewReports}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-blue-700 hover:text-blue-700 transition-colors whitespace-nowrap"
                >
                  <BarChart2 className="h-3.5 w-3.5" />
                  Relatórios Gerenciais
                </button>
              )}
              <span className="font-mono text-xs text-slate-500 tabular-nums shrink-0">
                {filtered.length} {filtered.length === 1 ? 'registro' : 'registros'}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  aria-label="Buscar no razão consolidado"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar descrição, NF ou obra..."
                  className="h-9 w-60 rounded-lg border border-slate-300 bg-white pl-8 pr-3 text-xs text-slate-900 focus:border-blue-700 focus:outline-none"
                />
              </div>

              <select
                aria-label="Filtrar por obra"
                value={obraFilter}
                onChange={(e) => setObraFilter(e.target.value)}
                className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-700 focus:border-blue-700 focus:outline-none"
              >
                <option value="todas">Todas as Obras</option>
                {obras.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.code} — {o.name}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filtrar por natureza de custo"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-700 focus:border-blue-700 focus:outline-none"
              >
                <option value="todas">Todas as Naturezas</option>
                {COST_CATEGORY_GROUPS.map((group) => (
                  <optgroup key={group.label} label={group.label}>
                    {group.items.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </optgroup>
                ))}
                {customCategories.length > 0 && (
                  <optgroup label="Naturezas Personalizadas">
                    {customCategories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </optgroup>
                )}
                <option value="Receita / Medição">Receita / Medição</option>
              </select>
            </div>

            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
              {(
                [
                  { id: 'todos', label: 'Todos' },
                  { id: 'custo_realizado', label: 'Valor Gasto' },
                  { id: 'custo_previsto', label: 'Valor Previsto' },
                  { id: 'receita', label: 'Receitas' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setTypeFilter(tab.id)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-all duration-200 ease-out whitespace-nowrap shrink-0 ${
                    typeFilter === tab.id
                      ? 'bg-white text-slate-900 shadow-[0_1px_3px_rgba(15,23,42,0.08)]'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div key={typeFilter} className="tab-panel-enter">
        {filtered.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-slate-900">
              Nenhum lançamento encontrado para este filtro
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Selecione outra obra ou limpe os termos de busca.
            </p>
            {(obraFilter !== 'todas' ||
              categoryFilter !== 'todas' ||
              typeFilter !== 'todos' ||
              search.trim() !== '') && (
              <button
                type="button"
                onClick={() => {
                  setObraFilter('todas');
                  setCategoryFilter('todas');
                  setTypeFilter('todos');
                  setSearch('');
                }}
                className="mt-3 text-xs font-medium text-blue-700 hover:underline"
              >
                Limpar filtros
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 pl-6 pr-3">Data</th>
                  <th className="py-3 px-3">Obra</th>
                  <th className="py-3 px-3">Centro de Custo / Categoria</th>
                  <th className="py-3 px-3">Tipo</th>
                  <th className="py-3 px-3">Discriminação e Doc.</th>
                  <th className="py-3 px-3 text-right">Qtd. / Un.</th>
                  <th className="py-3 px-3 text-right">Valor Previsto</th>
                  <th className="py-3 pl-3 pr-6 text-right">Valor Gasto / Receita</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filtered.map(({ obraId, obraCode, obraName, ccLabel, categoryLabel, entry }) => {
                  const computedUnitPrice =
                    entry.unitPrice !== undefined
                      ? entry.unitPrice
                      : entry.quantity && entry.quantity > 0
                      ? entry.amount / entry.quantity
                      : undefined;
                  return (
                    <tr key={entry.id} className="hover:bg-blue-50/35 transition-colors">
                      <td className="py-3 pl-6 pr-3 font-mono text-xs tabular-nums text-slate-600 whitespace-nowrap">
                        {formatDateBR(entry.date)}
                      </td>
                      <td className="py-3 px-3 max-w-[210px] overflow-hidden">
                        <button
                          type="button"
                          onClick={() => onSelectObra(obraId)}
                          className="inline-flex max-w-full min-w-0 items-center gap-1 text-xs font-medium text-blue-700 hover:underline text-left"
                        >
                          <span className="font-mono shrink-0">{obraCode}</span>
                          <span className="truncate min-w-0">{obraName}</span>
                          <ArrowUpRight className="h-3 w-3 shrink-0" />
                        </button>
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-700 max-w-[210px]">
                        <div className="truncate">{ccLabel}</div>
                        <div className="text-[11px] text-slate-500 truncate">{categoryLabel}</div>
                      </td>
                      <td className="py-3 px-3 text-xs font-medium whitespace-nowrap">
                        <span
                          className={
                            entry.type === 'receita'
                              ? 'text-emerald-700'
                              : entry.type === 'custo_previsto'
                              ? 'text-blue-700'
                              : 'text-slate-800'
                          }
                        >
                          {entry.type === 'custo_realizado'
                            ? 'Valor Gasto'
                            : entry.type === 'custo_previsto'
                            ? 'Valor Previsto'
                            : 'Receita'}
                        </span>
                      </td>
                      <td className="py-3 px-3">
                        <div className="text-sm text-slate-900 max-w-xs truncate">
                          {entry.description}
                        </div>
                        <div className="text-xs text-slate-500">
                          {entry.supplierOrClient} · <span className="font-mono">{entry.documentNumber}</span>
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right whitespace-nowrap">
                        {entry.type !== 'receita' && entry.quantity !== undefined ? (
                          <div>
                            <span className="font-mono text-xs tabular-nums font-medium text-slate-900">
                              {formatQuantity(entry.quantity)} {entry.unit || 'un'}
                            </span>
                            {computedUnitPrice !== undefined && (
                              <span className="block font-mono text-[11px] tabular-nums text-slate-500">
                                {formatCurrency(computedUnitPrice)}/{entry.unit || 'un'}
                              </span>
                            )}
                          </div>
                        ) : entry.type !== 'receita' && entry.unit ? (
                          <span className="font-mono text-xs text-slate-600">{entry.unit}</span>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-xs tabular-nums font-semibold whitespace-nowrap text-blue-700">
                        {entry.type === 'custo_previsto' ? formatCurrency(entry.amount) : (
                          <span className="font-normal text-slate-300">—</span>
                        )}
                      </td>
                      <td
                        className={`py-3 pl-3 pr-6 text-right font-mono text-xs tabular-nums font-semibold whitespace-nowrap ${
                          entry.type === 'receita'
                            ? 'text-emerald-700'
                            : entry.type === 'custo_realizado'
                            ? 'text-slate-900'
                            : 'text-slate-300 font-normal'
                        }`}
                      >
                        {entry.type === 'custo_previsto'
                          ? '—'
                          : `${entry.type === 'receita' ? '+' : '-'}${formatCurrency(entry.amount)}`}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="border-t border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-900">
                  <td className="py-3 pl-6 pr-3" colSpan={6}>
                    Subtotal filtrado ({filtered.length}{' '}
                    {filtered.length === 1 ? 'registro' : 'registros'}) · Receitas:{' '}
                    <span className="font-mono text-emerald-700">
                      +{formatCurrency(totalReceitas)}
                    </span>
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-blue-700 whitespace-nowrap">
                    {formatCurrency(totalCustosPrevistos)}
                  </td>
                  <td className="py-3 pl-3 pr-6 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                    -{formatCurrency(totalCustosRealizados)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
        </div>
      </section>
    </div>
  );
}
