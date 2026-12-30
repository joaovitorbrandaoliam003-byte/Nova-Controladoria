import {validReserveBreakdown,reserveAmounts} from '../utils/encargoReserve';
import {isTaxProvisionEntry} from '../utils/cashProjection';
import { useRegistrationYear, useFinancialYear, currentFinancialYear } from './FinancialYear';
import { budgetAmount, readBudget, type BudgetItem } from '../utils/budgetIntake';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X, Plus, Target, Receipt, TrendingUp, Check } from 'lucide-react';
import {
  computeObraSummary,
  formatCurrency,
  formatQuantity,
  formatSignedCurrency,
} from '../utils/finance';
import {
  COST_CATEGORIES,
  COST_CATEGORY_GROUPS,
  ENTRY_UNITS,
  getCategoryGroupLabel,
  type CentroCusto,
  type Lancamento,
  type LancamentoPaymentStatus,
  type LancamentoType,
  type Obra,
  type ObraStatus,
} from '../types/construction';

const CUSTOM_CATEGORY_VALUE = '__custom__';
import type { CreateEntryPayload, CreateObraPayload } from '../services/api';

interface CostCategoryFieldProps {
  id: string;
  label: string;
  selectedValue: string;
  isCustom: boolean;
  customValue: string;
  customCategories: string[];
  onSelectChange: (value: string) => void;
  onCustomValueChange: (value: string) => void;
  onQuickSaveCustom?: (category: string) => void;
  onOpenSettings?: () => void;
}

function CostCategoryField({
  id,
  label,
  selectedValue,
  isCustom,
  customValue,
  customCategories,
  onSelectChange,
  onCustomValueChange,
  onQuickSaveCustom,
  onOpenSettings,
}: CostCategoryFieldProps) {
  const [groupFilter, setGroupFilter] = useState<string>('todos');

  const visibleGroups = useMemo(() => {
    if (groupFilter === 'todos') return COST_CATEGORY_GROUPS;
    if (groupFilter === '__custom__') return [];
    return COST_CATEGORY_GROUPS.filter((g) => g.label === groupFilter);
  }, [groupFilter]);

  const activeGroupLabel = useMemo(() => {
    if (isCustom) return 'Nova Natureza Personalizada';
    return getCategoryGroupLabel(selectedValue, customCategories);
  }, [isCustom, selectedValue, customCategories]);

  const handleSaveCustomInline = () => {
    const cleaned = customValue.trim();
    if (!cleaned) return;
    onQuickSaveCustom?.(cleaned);
    onSelectChange(cleaned);
  };

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor={id} className="block text-xs font-medium text-slate-700">
          {label}
        </label>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              if (isCustom) {
                onSelectChange(customCategories[0] || 'Equipamentos');
              } else {
                onSelectChange(CUSTOM_CATEGORY_VALUE);
              }
            }}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-700 hover:underline whitespace-nowrap"
          >
            <Plus className="h-3 w-3" />
            {isCustom ? 'Escolher da lista' : 'Nova categoria'}
          </button>
          {onOpenSettings && (
            <button
              type="button"
              onClick={onOpenSettings}
              className="text-[11px] font-medium text-slate-500 hover:text-blue-700 hover:underline whitespace-nowrap"
            >
              Configurações
            </button>
          )}
        </div>
      </div>

      {!isCustom && (
        <div className="flex items-center gap-1.5">
          <select
            aria-label={`Filtrar grupo de ${label}`}
            value={groupFilter}
            onChange={(e) => {
              const nextGroup = e.target.value;
              setGroupFilter(nextGroup);
              if (nextGroup === '__custom__' && customCategories.length > 0) {
                onSelectChange(customCategories[0]);
              } else if (nextGroup !== 'todos' && nextGroup !== '__custom__') {
                const grp = COST_CATEGORY_GROUPS.find((g) => g.label === nextGroup);
                if (grp && !(grp.items as readonly string[]).includes(selectedValue)) {
                  onSelectChange(grp.items[0]);
                }
              }
            }}
            className="h-10 w-40 shrink-0 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-700 focus:border-blue-700 focus:outline-none"
          >
            <option value="todos">Todos os grupos ({COST_CATEGORIES.length + customCategories.length})</option>
            {customCategories.length > 0 && (
              <option value="__custom__">Personalizadas ({customCategories.length})</option>
            )}
            {COST_CATEGORY_GROUPS.map((group) => (
              <option key={group.label} value={group.label}>
                {group.label} ({group.items.length})
              </option>
            ))}
          </select>

          <select
            id={id}
            value={selectedValue}
            onChange={(e) => onSelectChange(e.target.value)}
            className="h-10 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
          >
            {(groupFilter === 'todos' || groupFilter === '__custom__') &&
              customCategories.length > 0 && (
                <optgroup label="Naturezas Personalizadas">
                  {customCategories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </optgroup>
              )}
            {visibleGroups.map((group) => (
              <optgroup key={group.label} label={group.label}>
                {group.items.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </optgroup>
            ))}
            <option value={CUSTOM_CATEGORY_VALUE}>
              + Definir nova categoria personalizada...
            </option>
          </select>
        </div>
      )}

      {isCustom && (
        <div className="flex items-center gap-2">
          <input
            id={id}
            type="text"
            maxLength={60}
            value={customValue}
            onChange={(e) => onCustomValueChange(e.target.value)}
            placeholder="Ex: Climatização / HVAC, SPDA, Automação Predial..."
            className="h-10 w-full rounded-lg border border-blue-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
          />
          {onQuickSaveCustom && customValue.trim() && (
            <button
              type="button"
              onClick={handleSaveCustomInline}
              className="h-10 rounded-lg bg-blue-700 px-3 text-xs font-medium text-white hover:bg-blue-800 whitespace-nowrap shrink-0"
            >
              Salvar na lista
            </button>
          )}
        </div>
      )}

      <p className="text-xs text-slate-500 truncate">
        Grupo: <span className="font-medium text-slate-700">{activeGroupLabel}</span>
      </p>
    </div>
  );
}

interface ObraModalProps {
  isOpen: boolean;
  initialObra?: Obra | null;
  nextCodeSuggestion: string;
  customCategories?: string[];
  onAddCustomCategory?: (category: string) => void;
  onOpenSettings?: () => void;
  onClose: () => void;
  onSave: (payload: CreateObraPayload, editingId?: string, budget?: BudgetItem[]) => Promise<void>;
}

const DEFAULT_PRIMARY_COST_CENTER: Array<Omit<CentroCusto, 'id'>> = [
  { code: 'CC-01', name: 'Centro de Custo da Obra', category: 'Geral', plannedBudget: 0 },
];

export function ObraModal({
  isOpen,
  initialObra,
  nextCodeSuggestion,
  customCategories = [],
  onAddCustomCategory,
  onOpenSettings,
  onClose,
  onSave,
}: ObraModalProps) {
  const [budget, setBudget] = useState<BudgetItem[]>([]);
  const [readingBudget, setReadingBudget] = useState(false);
  const [budgetFile, setBudgetFile] = useState('');
  const [code, setCode] = useState('');
  const exercise = useRegistrationYear();
  const [registrationYear,setRegistrationYear]=useState('');
  const defaultYear = exercise === 'all' ? String(currentFinancialYear()) : exercise;
  const [name, setName] = useState('');
  const [scope, setScope] = useState('');
  const [client, setClient] = useState('');
  const [location, setLocation] = useState('');
  const [manager, setManager] = useState('');
  const [status, setStatus] = useState<ObraStatus>('Em Andamento');
  const [startDate, setStartDate] = useState(defaultYear+'-01-01');
  const [endDate, setEndDate] = useState(defaultYear+'-12-31');
  const [contractValue, setContractValue] = useState('');
  const [modality, setModality] = useState<CreateObraPayload['modality']>();
  const contractMode = modality === 'fixed' ? 'fixed' : 'variable';
  const [ccName, setCcName] = useState('');
  const [ccNameTouched, setCcNameTouched] = useState(false);
  const [ccCategory, setCcCategory] = useState('Geral');
  const [ccIsCustomCategory, setCcIsCustomCategory] = useState(false);
  const [ccCustomCategory, setCcCustomCategory] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const knownCategories = useMemo(
    () => new Set<string>([...COST_CATEGORIES, ...customCategories]),
    [customCategories]
  );

  const wasOpenRef = useRef(false);

  useEffect(() => {
    const justOpened = isOpen && !wasOpenRef.current;
    wasOpenRef.current = isOpen;
    if (!justOpened) return;
    setBudget([]);
    setBudgetFile('');
    setError('');
    if (initialObra) {
      setCode(initialObra.code);
      setName(initialObra.name);
      setScope(initialObra.scope ?? '');
      setClient(initialObra.client);
      setLocation(initialObra.location);
      setManager(initialObra.manager === 'Controladoria' ? '' : initialObra.manager);
      setStatus(initialObra.status);
      setRegistrationYear(String(initialObra.registrationYear ?? initialObra.startDate.slice(0,4)));
      setStartDate(initialObra.startDate);
      setEndDate(initialObra.endDate);
      setModality(initialObra.modality ?? (initialObra.contractMode === 'variable' ? undefined : 'fixed'));
      setContractValue(String(initialObra.contractValue));
      const primaryCc = initialObra.costCenters[0];
      setCcName(primaryCc?.name ?? '');
      setCcNameTouched(true);
      const rawCat = primaryCc?.category?.trim() || 'Geral';
      if (knownCategories.has(rawCat)) {
        setCcIsCustomCategory(false);
        setCcCategory(rawCat);
        setCcCustomCategory('');
      } else {
        setCcIsCustomCategory(true);
        setCcCategory(CUSTOM_CATEGORY_VALUE);
        setCcCustomCategory(rawCat);
      }
    } else {
      setCode(nextCodeSuggestion);
      setName('');
      setScope('');
      setClient('');
      setLocation('');
      setManager('');
      setStatus('Em Andamento');
      setRegistrationYear(defaultYear);
      setStartDate(defaultYear+'-01-01');
      setEndDate(defaultYear+'-12-31');
      setModality(undefined);
      setContractValue('');
      setCcName('');
      setCcNameTouched(false);
      setCcIsCustomCategory(false);
      setCcCategory('Geral');
      setCcCustomCategory('');
    }
  }, [isOpen, initialObra, nextCodeSuggestion, knownCategories, defaultYear]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (readingBudget || submitting) return;
    if (budget.some(item => !item.category.trim() || !(budgetAmount(item.amount)>0) || budgetAmount(item.amount)>9999999999999.99)) {
      setError('Revise a natureza e o valor de todos os itens do orçamento.');
      return;
    }
    if (!initialObra && !modality) {setError('Selecione a modalidade contratual.');return;}
    const parsedContract = contractMode === 'variable' ? 0 : Number(contractValue);
    if (!code.trim() || !name.trim() || !client.trim()) {
      setError('Informe código, nome da obra e cliente.');
      return;
    }
    if (contractMode === 'fixed' && (!Number.isFinite(parsedContract) || parsedContract < 0 || contractValue.trim() === '')) {
      setError('Informe um valor de contrato válido.');
      return;
    }

    if (!manager.trim()) {
      setError('Informe o nome do responsável pela obra.');
      return;
    }

    const hasEditableSingleCc = !initialObra || initialObra.costCenters.length <= 1;
    const resolvedCcName = ccName.trim() || `Centro de Custo — ${name.trim()}`;
    const resolvedObraCode = code.trim();
    const resolvedCcCategory = ccIsCustomCategory
      ? ccCustomCategory.trim()
      : ccCategory.trim();

    if (hasEditableSingleCc && ccIsCustomCategory && !resolvedCcCategory) {
      setError('Informe o nome da categoria de custo personalizada.');
      return;
    }

    if (hasEditableSingleCc && ccIsCustomCategory && resolvedCcCategory) {
      onAddCustomCategory?.(resolvedCcCategory);
    }

    setSubmitting(true);
    try {
      await onSave(
        {
          code: resolvedObraCode,
          name: name.trim(),
          scope: scope.trim(),
          client: client.trim(),
          location: location.trim() || 'Brasil',
          manager: manager.trim(),
          status,
          registrationYear:Number(registrationYear),
          startDate,
          endDate,
          contractValue: parsedContract,
          ...(!initialObra ? { contractMode, modality } : {}),
          costCenters: hasEditableSingleCc
            ? [
                {
                  ...DEFAULT_PRIMARY_COST_CENTER[0],
                  category: resolvedCcCategory || 'Geral',
                  code: resolvedObraCode,
                  name: resolvedCcName,
                  plannedBudget: 0,
                },
              ]
            : undefined,
        },
        initialObra?.id,
        initialObra ? undefined : budget
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar obra.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="obra-modal-title"
    >
      <div className="tab-panel-enter w-full max-w-3xl rounded-2xl border border-slate-200 bg-white shadow-2xl max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <h2 id="obra-modal-title" className="text-lg font-semibold text-slate-900">
            {initialObra ? 'Editar Obra' : 'Cadastrar Nova Obra'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar modal de obra"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800 transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto px-6 py-5 space-y-5">
          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
              {error}
            </div>
          )}

          {!initialObra && <fieldset disabled={submitting||readingBudget} className="rounded-xl border border-slate-200 p-4 space-y-2">
            <legend className="px-2 font-semibold">Orçamento inicial</legend>
            <label className="block text-sm font-medium" htmlFor="new-obra-budget">Importar foto ou planilha Excel</label>
            <input id="new-obra-budget" type="file" accept=".xlsx,image/png,image/jpeg,image/webp" onChange={async event => {
              const file=event.target.files?.[0];event.target.value='';
              if(!file)return;
              setError('');setReadingBudget(true);
              try{
                const items=await readBudget(file);
                if(!items.length)throw new Error('Nenhuma linha reconhecida. Tente uma foto mais nítida ou um Excel com colunas Descrição e Valor total.');
                setBudget(items);setBudgetFile(file.name);
              }catch(err){setError(err instanceof Error?err.message:'Falha na leitura do arquivo.');}
              finally{setReadingBudget(false);}
            }}/>
            {readingBudget&&<p role="status">Lendo orçamento…</p>}
            {budgetFile&&<p className="text-sm">Prévia de {budgetFile}. Confira as linhas e os valores com o original.</p>}
            {budget.map((item,index)=><div key={index} className="grid grid-cols-[1fr_8rem_auto] gap-2">
              <input aria-label={'Natureza '+(index+1)} className="rounded border px-2 py-1" value={item.category} onChange={e=>setBudget(rows=>rows.map((row,i)=>i===index?{...row,category:e.target.value}:row))}/>
              <input aria-label={'Valor '+(index+1)} className="rounded border px-2 py-1" inputMode="decimal" value={item.amount} onChange={e=>setBudget(rows=>rows.map((row,i)=>i===index?{...row,amount:e.target.value}:row))}/>
              <button type="button" aria-label={'Remover item '+(index+1)} onClick={()=>setBudget(rows=>rows.filter((_,i)=>i!==index))}>Remover</button>
            </div>)}
            <button type="button" className="text-sm text-blue-700 underline" onClick={()=>setBudget(rows=>[...rows,{category:'',amount:''}])}>Adicionar item</button>
            {budget.length>0&&<p className="text-sm font-semibold">{budget.length} itens · {formatCurrency(budget.reduce((sum,item)=>sum+(budgetAmount(item.amount)||0),0))}</p>}
          </fieldset>}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="obra-code" className="block text-xs font-medium text-slate-700 mb-1.5">
                Código da Obra
              </label>
              <input
                id="obra-code"
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="OBR-004"
                className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm font-mono text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="obra-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                Nome do Empreendimento / Obra
              </label>
              <input
                id="obra-name"
                type="text"
                value={name}
                onChange={(e) => {
                  const val = e.target.value;
                  setName(val);
                  if (!initialObra && !ccNameTouched) {
                    setCcName(val.trim());
                  }
                }}
                placeholder="Ex: Edifício Comercial Horizonte"
                className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
              />
            </div>
          </div>

          <div>
            <label htmlFor="obra-scope" className="block text-xs font-medium text-slate-700 mb-1.5">
              Escopo da Obra
            </label>
            <textarea
              id="obra-scope"
              rows={2}
              value={scope}
              onChange={(e) => setScope(e.target.value)}
              placeholder="Descreva o escopo da obra: serviços contratados, área construída, etapas e entregas previstas..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15 resize-y"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="obra-client" className="block text-xs font-medium text-slate-700 mb-1.5">
                Cliente / Contratante
              </label>
              <input
                id="obra-client"
                type="text"
                value={client}
                onChange={(e) => setClient(e.target.value)}
                placeholder="Ex: Construtora Horizonte S.A."
                className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
              />
            </div>
            <div className="space-y-2">
              {!initialObra && <><label htmlFor="obra-contract-mode" className="block text-xs font-medium text-slate-700">Modalidade contratual</label>
              <select id="obra-contract-mode" required value={modality ?? ''} onChange={e=>setModality(e.target.value as CreateObraPayload['modality'])} className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900">
                <option value="">Selecione a modalidade</option><option value="fixed">Valor global</option>
                <option value="hh">Fornecimento de HH</option><option value="unit">Preços unitários</option><option value="mixed">Misto ou híbrido</option>
              </select></>}
              {contractMode === 'variable' ? <div className="rounded-lg border border-blue-100 bg-blue-50 p-3 text-xs leading-relaxed text-blue-900">Sem valor global obrigatório. Informe o líquido da nota fiscal. O recebimento entra no caixa apenas na baixa.</div> : <div>
              <label htmlFor="obra-contract" className="block text-xs font-medium text-slate-700 mb-1.5">
                Valor Global do Contrato (R$)
              </label>
              <input
                id="obra-contract"
                type="number"
                step="0.01"
                min="0"
                value={contractValue}
                onChange={(e) => setContractValue(e.target.value)}
                placeholder="1000000"
                className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm font-mono tabular-nums text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
              />
              </div>}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="obra-location" className="block text-xs font-medium text-slate-700 mb-1.5">
                Cidade / UF
              </label>
              <input
                id="obra-location"
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="São Paulo, SP"
                className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
              />
            </div>
            <div>
              <label htmlFor="obra-manager" className="block text-xs font-medium text-slate-700 mb-1.5">
                Responsável pela obra *
              </label>
              <input
                id="obra-manager"
                type="text"
                required
                value={manager}
                onChange={(e) => setManager(e.target.value)}
                placeholder="Nome do engenheiro ou gestor responsável"
                className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
              />
            </div>
            <div>
              <label htmlFor="obra-status" className="block text-xs font-medium text-slate-700 mb-1.5">
                Situação da Obra
              </label>
              <select
                id="obra-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as ObraStatus)}
                className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
              >
                <option value="Em Andamento">Em Andamento</option>
                <option value="Planejamento">Planejamento</option>
                <option value="Concluída">Concluída</option>
                <option value="Pausada">Pausada</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="obra-year" className="block text-xs font-medium text-slate-700 mb-1.5">Ano de cadastro da obra</label>
              <input id="obra-year" type="number" min="1900" max="2100" required value={registrationYear} onChange={e=>setRegistrationYear(e.target.value)} className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"/>
              <p className="mt-1 text-xs text-slate-500">Agrupa a obra com todo o histórico financeiro.</p>
            </div>
            <div>
              <label htmlFor="obra-start" className="block text-xs font-medium text-slate-700 mb-1.5">
                Início Previsto
              </label>
              <input
                id="obra-start"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm font-mono text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
              />
            </div>
            <div>
              <label htmlFor="obra-end" className="block text-xs font-medium text-slate-700 mb-1.5">
                Entrega Prevista
              </label>
              <input
                id="obra-end"
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm font-mono text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
              />
            </div>
          </div>

          {initialObra && initialObra.costCenters.length > 1 ? (
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
              <span>
                Centros de custo vinculados:{' '}
                <strong className="font-mono text-slate-900">
                  {initialObra.costCenters.map((c) => `${c.code} — ${c.name}`).join(', ')}
                </strong>
              </span>
            </div>
          ) : (
            <div className="border-t border-slate-200 pt-4 space-y-3.5">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Centro de Custo da Obra ({code.trim() || 'Código da Obra'})
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  O Valor Previsto e o Desembolso serão somados diretamente pelos lançamentos feitos dentro desta obra, sem alterar o Valor Global do Contrato.
                </p>
              </div>

              <div>
                <label htmlFor="obra-cc-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Nome do Centro de Custo Único
                </label>
                <input
                  id="obra-cc-name"
                  type="text"
                  value={ccName}
                  onChange={(e) => {
                    setCcNameTouched(true);
                    setCcName(e.target.value);
                  }}
                  placeholder="Ex: Edifício Comercial Horizonte"
                  className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
                />
              </div>

              <CostCategoryField
                id="obra-cc-category"
                label="Natureza / Categoria Padrão do Centro"
                selectedValue={ccCategory}
                isCustom={ccIsCustomCategory}
                customValue={ccCustomCategory}
                customCategories={customCategories}
                onSelectChange={(val) => {
                  if (val === CUSTOM_CATEGORY_VALUE) {
                    setCcIsCustomCategory(true);
                    setCcCategory(CUSTOM_CATEGORY_VALUE);
                  } else {
                    setCcIsCustomCategory(false);
                    setCcCategory(val);
                    setCcCustomCategory('');
                  }
                }}
                onCustomValueChange={setCcCustomCategory}
                onQuickSaveCustom={(cat) => {
                  onAddCustomCategory?.(cat);
                }}
                onOpenSettings={
                  onOpenSettings
                    ? () => {
                        onClose();
                        onOpenSettings();
                      }
                    : undefined
                }
              />

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs">
                <span className="text-slate-600">
                  Modalidade / valor:{' '}
                  <strong className="font-mono text-slate-900 tabular-nums">
                    {contractMode === 'variable' ? modality==='hh'?'HH':modality==='unit'?'Preços unitários':modality==='mixed'?'Misto':'A validar' : formatCurrency(Number(contractValue) || 0)}
                  </strong>
                </span>
                <span className="text-slate-500">
                  Custos previstos e realizados são lançados por item dentro da obra.
                </span>
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-10 items-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex h-10 items-center rounded-lg bg-blue-700 px-4 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              {submitting
                ? 'Salvando...'
                : initialObra
                ? 'Salvar Alterações'
                : 'Criar Obra'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface CostCenterModalProps {
  isOpen: boolean;
  initialCostCenter?: CentroCusto | null;
  nextCodeSuggestion: string;
  customCategories?: string[];
  onAddCustomCategory?: (category: string) => void;
  onOpenSettings?: () => void;
  onClose: () => void;
  onSave: (payload: Omit<CentroCusto, 'id'>, editingId?: string) => Promise<void>;
}

export function CostCenterModal({
  isOpen,
  initialCostCenter,
  nextCodeSuggestion,
  customCategories = [],
  onAddCustomCategory,
  onOpenSettings,
  onClose,
  onSave,
}: CostCenterModalProps) {
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState('Equipamentos');
  const [isCustomCategory, setIsCustomCategory] = useState(false);
  const [customCategory, setCustomCategory] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const knownCategories = useMemo(
    () => new Set<string>([...COST_CATEGORIES, ...customCategories]),
    [customCategories]
  );

  const ccWasOpenRef = useRef(false);

  useEffect(() => {
    const justOpened = isOpen && !ccWasOpenRef.current;
    ccWasOpenRef.current = isOpen;
    if (!justOpened) return;
    setError('');
    if (initialCostCenter) {
      setCode(initialCostCenter.code);
      setName(initialCostCenter.name);
      const isKnown = knownCategories.has(initialCostCenter.category);
      if (isKnown) {
        setIsCustomCategory(false);
        setCategory(initialCostCenter.category);
        setCustomCategory('');
      } else {
        setIsCustomCategory(true);
        setCategory(CUSTOM_CATEGORY_VALUE);
        setCustomCategory(initialCostCenter.category);
      }
    } else {
      setCode(nextCodeSuggestion);
      setName('');
      setIsCustomCategory(false);
      setCategory('Equipamentos');
      setCustomCategory('');
    }
  }, [isOpen, initialCostCenter, nextCodeSuggestion, knownCategories]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!code.trim() || !name.trim()) {
      setError('Informe código e nome do centro de custo.');
      return;
    }

    const resolvedCategory = isCustomCategory
      ? customCategory.trim()
      : category.trim();
    if (isCustomCategory && !resolvedCategory) {
      setError('Informe o nome da categoria de custo personalizada.');
      return;
    }
    if (isCustomCategory && resolvedCategory) {
      onAddCustomCategory?.(resolvedCategory);
    }

    setSubmitting(true);
    try {
      await onSave(
        {
          code: code.trim(),
          name: name.trim(),
          category: resolvedCategory || 'Geral',
          plannedBudget: 0,
          monthlyTargets: {},
        },
        initialCostCenter?.id
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar centro de custo.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cc-modal-title"
    >
      <div className="tab-panel-enter w-full max-w-xl rounded-2xl border border-slate-200 bg-white shadow-2xl max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <h2 id="cc-modal-title" className="text-lg font-semibold text-slate-900">
            {initialCostCenter
              ? 'Editar Centro de Custo da Obra'
              : 'Novo Centro de Custo'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar modal de centro de custo"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto px-6 py-5 space-y-4">
          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="cc-code" className="block text-xs font-medium text-slate-700 mb-1.5">
                Código
              </label>
              <input
                id="cc-code"
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="CC-01"
                className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm font-mono text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="cc-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                Nome do Centro de Custo
              </label>
              <input
                id="cc-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex: Construção Sistema SVO5"
                className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
              />
            </div>
          </div>

          <CostCategoryField
            id="cc-category"
            label="Natureza / Categoria de Custo"
            selectedValue={category}
            isCustom={isCustomCategory}
            customValue={customCategory}
            customCategories={customCategories}
            onSelectChange={(val) => {
              if (val === CUSTOM_CATEGORY_VALUE) {
                setIsCustomCategory(true);
                setCategory(CUSTOM_CATEGORY_VALUE);
              } else {
                setIsCustomCategory(false);
                setCategory(val);
                setCustomCategory('');
              }
            }}
            onCustomValueChange={setCustomCategory}
            onQuickSaveCustom={(cat) => {
              onAddCustomCategory?.(cat);
            }}
            onOpenSettings={
              onOpenSettings
                ? () => {
                    onClose();
                    onOpenSettings();
                  }
                : undefined
            }
          />

          <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-10 items-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex h-10 items-center rounded-lg bg-blue-700 px-4 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              {submitting ? 'Salvando...' : 'Salvar Centro de Custo'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface EntryModalProps {
  isOpen: boolean;
  obras?: Obra[];
  currentObra?: Obra | null;
  defaultObraId?: string | null;
  costCenters: CentroCusto[];
  initialEntry?: Lancamento | null;
  defaultCostCenterId?: string | null;
  defaultType?: LancamentoType;
  customCategories?: string[];
  onAddCustomCategory?: (category: string) => void;
  onOpenSettings?: () => void;
  onClose: () => void;
  onSave: (
    payload: CreateEntryPayload,
    editingEntryId?: string,
    targetObraId?: string
  ) => Promise<void>;
}

export function EntryModal({
  isOpen,
  obras,
  currentObra,
  defaultObraId,
  costCenters,
  initialEntry,
  defaultCostCenterId,
  defaultType = 'custo_realizado',
  customCategories = [],
  onAddCustomCategory,
  onOpenSettings,
  onClose,
  onSave,
}: EntryModalProps) {
  const [selectedObraId, setSelectedObraId] = useState<string>('');
  const [type, setType] = useState<LancamentoType>(defaultType);
  const [costCenterId, setCostCenterId] = useState<string>('');
  const [costCategory, setCostCategory] = useState<string>('Equipamentos');
  const [isCustomCategory, setIsCustomCategory] = useState(false);
  const [customCategory, setCustomCategory] = useState('');
  const year=useFinancialYear();
  const defaultDate=()=>year==='all'||year===new Date().toISOString().slice(0,4)?new Date().toISOString().slice(0,10):year+'-01-01';
  const [date, setDate] = useState(defaultDate);
  const [competence,setCompetence]=useState('');
  const [due,setDue]=useState('');
  const [settlement,setSettlement]=useState('');
  const [expectedNet,setExpectedNet]=useState('');
  const [description, setDescription] = useState('');
  const [unit, setUnit] = useState('un');
  const [quantity, setQuantity] = useState('1');
  const [unitPrice, setUnitPrice] = useState('');
  const [supplierOrClient, setSupplierOrClient] = useState('');
  const [documentNumber, setDocumentNumber] = useState('');
  const [received, setReceived] = useState('');
  const [amount, setAmount] = useState('');
  const [status, setStatus] = useState<LancamentoPaymentStatus>('Pago');
  const [reserveKind,setReserveKind]=useState<'vacation'|'bonus'>('vacation');
  const [reserveData,setReserveData]=useState<import('../types/construction').EncargoReserve|undefined>(undefined);
  const reserveLocked=!!initialEntry&&isTaxProvisionEntry(initialEntry);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const knownCategories = useMemo(
    () => new Set<string>([...COST_CATEGORIES, ...customCategories]),
    [customCategories]
  );

  const selectedObra = useMemo(() => {
    if (obras && obras.length > 0) {
      return obras.find((o) => o.id === selectedObraId) ?? obras[0] ?? null;
    }
    return currentObra ?? null;
  }, [obras, selectedObraId, currentObra]);

  const activeCostCenters = useMemo(() => {
    if (selectedObra) return selectedObra.costCenters;
    return costCenters;
  }, [selectedObra, costCenters]);

  const obraPreview = useMemo(() => {
    if (!selectedObra) return null;
    const summary = computeObraSummary(selectedObra);
    const parsedDraft = Number(amount);
    const draftAmount =
      amount.trim() !== '' && Number.isFinite(parsedDraft) && parsedDraft > 0
        ? Math.round(parsedDraft * 100) / 100
        : 0;

    let basePrevisto = summary.totalPrevisto;
    let baseGasto = summary.totalRealizado;
    if (initialEntry) {
      if (initialEntry.type === 'custo_previsto') {
        basePrevisto = Math.max(0, Math.round((basePrevisto - initialEntry.amount) * 100) / 100);
      } else if (initialEntry.type === 'custo_realizado' && !isTaxProvisionEntry(initialEntry)) {
        baseGasto = Math.max(0, Math.round((baseGasto - initialEntry.amount) * 100) / 100);
      }
    }

    const projectedPrevisto =
      type === 'custo_previsto'
        ? Math.round((basePrevisto + draftAmount) * 100) / 100
        : basePrevisto;
    const projectedGasto =
      type === 'custo_realizado' && status!=='Reservado'
        ? Math.round((baseGasto + draftAmount) * 100) / 100
        : baseGasto;

    return {
      valorContrato: summary.receitaContratada,
      orcamentoBase: summary.orcamentoBase,
      lancamentosPrevistosAtual: summary.totalLancamentosPrevistos,
      projectedPrevisto,
      projectedGasto,
      projectedSaldoMeta: Math.round((projectedPrevisto - projectedGasto) * 100) / 100,
      draftAmount,
    };
  }, [selectedObra, amount, type, status, initialEntry]);

  const entryWasOpenRef = useRef(false);

  useEffect(() => {
    const justOpened = isOpen && !entryWasOpenRef.current;
    entryWasOpenRef.current = isOpen;
    if (!justOpened) return;
    setError('');
    const initObraId = defaultObraId || obras?.[0]?.id || '';
    setSelectedObraId(initObraId);
    const initObra = obras?.find((o) => o.id === initObraId) ?? obras?.[0];
    const pool = initObra ? initObra.costCenters : costCenters;

    const resolveDefaultCategory = (rawCategory?: string) => {
      if (rawCategory && rawCategory.trim() !== '' && rawCategory !== 'Geral') {
        return rawCategory.trim();
      }
      return 'Equipamentos';
    };

    const applyCategorySelection = (cat: string) => {
      const isKnown = knownCategories.has(cat);
      if (isKnown) {
        setIsCustomCategory(false);
        setCostCategory(cat);
        setCustomCategory('');
      } else {
        setIsCustomCategory(true);
        setCostCategory(CUSTOM_CATEGORY_VALUE);
        setCustomCategory(cat);
      }
    };

    if (initialEntry) {
      const matchedCc = pool.find((c) => c.id === initialEntry.costCenterId);
      setType(initialEntry.type);
      setCostCenterId(initialEntry.costCenterId || pool[0]?.id || '');
      applyCategorySelection(
        initialEntry.costCategory || resolveDefaultCategory(matchedCc?.category)
      );
      setDate(initialEntry.date);
      setCompetence(initialEntry.competenceDate||initialEntry.date);
      setDue(initialEntry.dueDate||'');
      setSettlement(initialEntry.settlementDate||(initialEntry.status==='Pago'||(initialEntry.receivedAmount??0)>0?initialEntry.date:''));
      setExpectedNet(initialEntry.expectedNetAmount===undefined?'':String(initialEntry.expectedNetAmount));
      setDescription(initialEntry.description);
      const initQty =
        initialEntry.quantity !== undefined && initialEntry.quantity > 0
          ? initialEntry.quantity
          : 1;
      const initUnitPrice =
        initialEntry.unitPrice !== undefined
          ? initialEntry.unitPrice
          : Math.round((initialEntry.amount / initQty) * 100) / 100;
      setUnit(initialEntry.unit || 'un');
      setQuantity(String(initQty));
      setUnitPrice(initialEntry.type === 'receita' ? '' : String(initUnitPrice));
      setSupplierOrClient(initialEntry.supplierOrClient);
      setDocumentNumber(initialEntry.documentNumber);
      setAmount(String(initialEntry.amount));
      setReceived(String(initialEntry.receivedAmount ?? (initialEntry.status === 'Pago' ? initialEntry.amount : 0)));
      setStatus(isTaxProvisionEntry(initialEntry)?'Reservado':initialEntry.status);
      setReserveData(initialEntry.reserveBreakdown);
      setReserveKind(initialEntry.reserveBreakdown?.bonusCents&&!initialEntry.reserveBreakdown?.vacationCents?'bonus':'vacation');
    } else {
      const initialCcId = defaultCostCenterId || pool[0]?.id || '';
      const matchedCc = pool.find((c) => c.id === initialCcId);
      setType(defaultType);
      setCostCenterId(initialCcId);
      applyCategorySelection(resolveDefaultCategory(matchedCc?.category));
      setDate(defaultDate());
      setCompetence(defaultDate());
      setDue('');
      setSettlement('');
      setExpectedNet('');
      setDescription('');
      setUnit('un');
      setQuantity('1');
      setUnitPrice('');
      setSupplierOrClient('');
      setDocumentNumber('');
      setAmount('');
      setReceived('');
      setStatus(defaultType === 'custo_previsto' ? 'Previsto' : defaultType === 'receita' ? 'Pendente' : 'Pago');
      setReserveData(undefined);setReserveKind('vacation');
    }
  }, [isOpen, initialEntry, defaultCostCenterId, defaultType, defaultObraId, obras, costCenters, knownCategories]);

  if (!isOpen) return null;

  const handleQuantityChange = (nextQty: string) => {
    setQuantity(nextQty);
    const q = Number(nextQty);
    const up = Number(unitPrice);
    const tot = Number(amount);
    if (Number.isFinite(q) && q > 0) {
      if (unitPrice.trim() !== '' && Number.isFinite(up) && up >= 0) {
        setAmount((Math.round(q * up * 100) / 100).toFixed(2));
      } else if (amount.trim() !== '' && Number.isFinite(tot) && tot > 0) {
        setUnitPrice((Math.round((tot / q) * 100) / 100).toFixed(2));
      }
    }
  };

  const handleUnitPriceChange = (nextUp: string) => {
    setUnitPrice(nextUp);
    const q = Number(quantity);
    const up = Number(nextUp);
    if (nextUp.trim() !== '' && Number.isFinite(up) && up >= 0 && Number.isFinite(q) && q > 0) {
      setAmount((Math.round(q * up * 100) / 100).toFixed(2));
    }
  };

  const handleAmountChange = (nextAmount: string) => {
    setAmount(nextAmount);
    if (type !== 'receita') {
      const q = Number(quantity);
      const tot = Number(nextAmount);
      if (nextAmount.trim() !== '' && Number.isFinite(tot) && tot > 0 && Number.isFinite(q) && q > 0) {
        setUnitPrice((Math.round((tot / q) * 100) / 100).toFixed(2));
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const parsedAmount = Number(amount);
    const parsedReceived = Number(received || 0);
    if (type==='receita' && !initialEntry) {
      if (!documentNumber.trim()) {setError('Informe a nota fiscal ou o documento de medição.');return;}
      if (parsedReceived>parsedAmount || (status==='Pago' && parsedReceived!==parsedAmount)) {
        setError('Para baixa parcial mantenha a nota pendente. O recebimento não pode superar o líquido.');return;
      }
    }
    const parsedQty = Number(quantity);
    if (type === 'receita' && (!Number.isFinite(parsedReceived) || parsedReceived < 0 || (status === 'Pago' && !received.trim()))) {
      setError('Informe o valor efetivamente recebido, inclusive zero quando aplicável.');
      return;
    }
    const cleanedUnit = unit.trim();

    if (!description.trim()) {
      setError('Informe a discriminação / descrição do lançamento.');
      return;
    }
    if (type !== 'receita') {
      if (!cleanedUnit) {
        setError('Informe a unidade do gasto (ex: un, kg, m², m³, h, diária).');
        return;
      }
      if (!Number.isFinite(parsedQty) || parsedQty <= 0) {
        setError('Informe uma quantidade maior que zero.');
        return;
      }
    }
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setError('Informe um valor total maior que zero.');
      return;
    }
    if (type !== 'receita' && !costCenterId) {
      setError('Selecione um centro de custo.');
      return;
    }

    const resolvedCostCategory = isCustomCategory
      ? customCategory.trim()
      : costCategory.trim();
    if (type !== 'receita' && isCustomCategory && !resolvedCostCategory) {
      setError('Informe o nome da categoria de custo personalizada.');
      return;
    }
    if (type !== 'receita' && isCustomCategory && resolvedCostCategory) {
      onAddCustomCategory?.(resolvedCostCategory);
    }

    if(type!=='custo_previsto'&&(status==='Pago'||type==='receita'&&parsedReceived>0)&&!settlement){setError('Informe a data efetiva da baixa.');return;}
    if(type!=='custo_previsto'&&status!=='Pago'&&status!=='Reservado'&&!due){setError('Informe o vencimento previsto.');return;}
    if(expectedNet!==''&&(!Number.isFinite(Number(expectedNet))||Number(expectedNet)<0||Number(expectedNet)>parsedAmount)){setError('Valor líquido previsto deve estar entre zero e o valor bruto.');return;}
    const roundedQty = Math.round(parsedQty * 10000) / 10000;
    const rawUnitPrice = Number(unitPrice);
    const resolvedUnitPrice =
      unitPrice.trim() !== '' && Number.isFinite(rawUnitPrice) && rawUnitPrice >= 0
        ? Math.round(rawUnitPrice * 100) / 100
        : Math.round((parsedAmount / roundedQty) * 100) / 100;

    const reserveDetail=status==='Reservado'?(reserveData??{vacationCents:reserveKind==='vacation'?Math.round(parsedAmount*100):0,bonusCents:reserveKind==='bonus'?Math.round(parsedAmount*100):0,source:'Lançamento manual'}):undefined;
    if(reserveLocked&&type!=='custo_realizado'){setError('Preserve o tipo do provisionamento.');return;}
    if(reserveLocked&&status!=='Reservado'){setError('A reserva não pode ser convertida em pagamento.');return;}
    if(status==='Reservado'&&(type!=='custo_realizado'||!['Mão de Obra Direta','Mão de Obra Indireta'].includes(resolvedCostCategory)||!competence||!validReserveBreakdown(reserveDetail,parsedAmount))){setError('Informe MOD/MOI, competência e composição válida. Para liberar, informe data e referência; o valor original deve permanecer igual.');return;}
    setSubmitting(true);
    try {
      await onSave(
        {
          type,
          costCenterId: type === 'receita' ? null : costCenterId,
          costCategory: type === 'receita' ? undefined : resolvedCostCategory || 'Geral',
          date,
          competenceDate:competence||date,
          dueDate:type==='custo_previsto'||status==='Reservado'?null:due||null,
          ...(reserveDetail?{reserveBreakdown:reserveDetail}:{}),
          settlementDate:type!=='custo_previsto'&&(status==='Pago'||type==='receita'&&parsedReceived>0)?settlement:null,
          expectedNetAmount:type==='receita' ? (!initialEntry ? parsedAmount : expectedNet!==''?Number(expectedNet):null) : null,
          description: description.trim(),
          unit: type === 'receita' ? undefined : cleanedUnit,
          quantity: type === 'receita' ? undefined : roundedQty,
          unitPrice: type === 'receita' ? undefined : resolvedUnitPrice,
          supplierOrClient: supplierOrClient.trim() || 'Não informado',
          documentNumber: documentNumber.trim() || 'S/N',
          amount: Math.round(parsedAmount * 100) / 100,
          ...(type === 'receita' ? {receivedAmount: Math.round(parsedReceived * 100) / 100} : {}),
          status: type==='receita' && !initialEntry && parsedReceived===parsedAmount ? 'Pago' : status,
        },
        initialEntry?.id,
        selectedObra?.id
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao registrar lançamento.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="entry-modal-title"
    >
      <div className="tab-panel-enter w-full max-w-2xl rounded-2xl border border-slate-200 bg-white shadow-2xl max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <h2 id="entry-modal-title" className="text-lg font-semibold text-slate-900">
            {initialEntry ? 'Editar Lançamento Financeiro' : 'Novo Lançamento Financeiro'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar modal de lançamento"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto px-6 py-5 space-y-4">
          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
              {error}
            </div>
          )}

          {obras && obras.length > 0 && !initialEntry && (
            <div>
              <label htmlFor="entry-obra" className="block text-xs font-medium text-slate-700 mb-1.5">
                Obra Vinculada
              </label>
              <select
                id="entry-obra"
                value={selectedObra?.id ?? ''}
                onChange={(e) => {
                  const nextObraId = e.target.value;
                  setSelectedObraId(nextObraId);
                  const nextObra = obras.find((o) => o.id === nextObraId);
                  const firstCc = nextObra?.costCenters[0];
                  setCostCenterId(firstCc?.id ?? '');
                  const nextCat =
                    firstCc?.category && firstCc.category.trim() !== '' && firstCc.category !== 'Geral'
                      ? firstCc.category.trim()
                      : 'Equipamentos';
                  if (knownCategories.has(nextCat)) {
                    setIsCustomCategory(false);
                    setCostCategory(nextCat);
                    setCustomCategory('');
                  } else {
                    setIsCustomCategory(true);
                    setCostCategory(CUSTOM_CATEGORY_VALUE);
                    setCustomCategory(nextCat);
                  }
                }}
                className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
              >
                {obras.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.code} — {o.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <span id="entry-type-label" className="block text-xs font-semibold text-slate-800 mb-2">
              Tipo de Lançamento
            </span>
            <div
              role="radiogroup"
              aria-labelledby="entry-type-label"
              className="grid grid-cols-1 sm:grid-cols-3 gap-2.5"
            >
              <button
                type="button"
                role="radio"
                aria-checked={type === 'custo_previsto'}
                onClick={() => {
                  setType('custo_previsto');
                  setStatus('Previsto');
                }}
                className={`relative flex flex-col items-start rounded-xl border p-3.5 text-left transition-all duration-150 ${
                  type === 'custo_previsto'
                    ? 'border-blue-600 bg-blue-50/75 ring-2 ring-blue-600/20'
                    : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/70'
                }`}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span
                    className={`inline-flex h-8 w-8 items-center justify-center rounded-lg ${
                      type === 'custo_previsto'
                        ? 'bg-blue-700 text-white'
                        : 'bg-blue-50 text-blue-700'
                    }`}
                  >
                    <Target className="h-4 w-4" aria-hidden="true" />
                  </span>
                  {type === 'custo_previsto' && (
                    <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-blue-700 text-white">
                      <Check className="h-3 w-3" aria-hidden="true" />
                    </span>
                  )}
                </div>
                <span
                  className={`mt-2.5 text-xs font-bold leading-snug ${
                    type === 'custo_previsto' ? 'text-blue-950' : 'text-slate-900'
                  }`}
                >
                  Valor Previsto
                </span>
                <span className="mt-1 text-[11px] leading-snug text-slate-600">
                  Custo planejado (soma no Valor Previsto; não altera o contrato)
                </span>
              </button>

              <button
                type="button"
                role="radio"
                aria-checked={type === 'custo_realizado'}
                onClick={() => {
                  setType('custo_realizado');
                  setStatus((prev) => (prev === 'Previsto' ? 'Pago' : prev));
                }}
                className={`relative flex flex-col items-start rounded-xl border p-3.5 text-left transition-all duration-150 ${
                  type === 'custo_realizado'
                    ? 'border-amber-600 bg-amber-50/70 ring-2 ring-amber-600/20'
                    : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/70'
                }`}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span
                    className={`inline-flex h-8 w-8 items-center justify-center rounded-lg ${
                      type === 'custo_realizado'
                        ? 'bg-slate-900 text-white'
                        : 'bg-amber-50 text-amber-700'
                    }`}
                  >
                    <Receipt className="h-4 w-4" aria-hidden="true" />
                  </span>
                  {type === 'custo_realizado' && (
                    <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-amber-700 text-white">
                      <Check className="h-3 w-3" aria-hidden="true" />
                    </span>
                  )}
                </div>
                <span
                  className={`mt-2.5 text-xs font-bold leading-snug ${
                    type === 'custo_realizado' ? 'text-slate-950' : 'text-slate-900'
                  }`}
                >
                  Desembolso
                </span>
                <span className="mt-1 text-[11px] leading-snug text-slate-600">
                  Desembolso realizado ou compromisso a pagar
                </span>
              </button>

              <button
                type="button"
                role="radio"
                aria-checked={type === 'receita'}
                onClick={() => {
                  if (type !== 'receita') {
                    setReceived('');
                    setStatus('Pendente');
                  }
                  setType('receita');
                }}
                className={`relative flex flex-col items-start rounded-xl border p-3.5 text-left transition-all duration-150 ${
                  type === 'receita'
                    ? 'border-emerald-600 bg-emerald-50/75 ring-2 ring-emerald-600/20'
                    : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/70'
                }`}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span
                    className={`inline-flex h-8 w-8 items-center justify-center rounded-lg ${
                      type === 'receita'
                        ? 'bg-emerald-700 text-white'
                        : 'bg-emerald-50 text-emerald-700'
                    }`}
                  >
                    <TrendingUp className="h-4 w-4" aria-hidden="true" />
                  </span>
                  {type === 'receita' && (
                    <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-emerald-700 text-white">
                      <Check className="h-3 w-3" aria-hidden="true" />
                    </span>
                  )}
                </div>
                <span
                  className={`mt-2.5 text-xs font-bold leading-snug ${
                    type === 'receita' ? 'text-emerald-950' : 'text-slate-900'
                  }`}
                >
                  Medição / Recebimento
                </span>
                <span className="mt-1 text-[11px] leading-snug text-slate-600">
                  Líquido da NF e baixa efetiva
                </span>
              </button>
            </div>
          </div>

          {type !== 'receita' && (
            <div className="space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="entry-cc" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Centro de Custo Único da Obra
                  </label>
                  {activeCostCenters.length === 0 ? (
                    <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                      Esta obra não possui centro de custo vinculado.
                    </p>
                  ) : activeCostCenters.length === 1 ? (
                    <div
                      id="entry-cc"
                      className="h-10 flex items-center rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-800 truncate"
                      title={`${activeCostCenters[0].code} — ${activeCostCenters[0].name}`}
                    >
                      <span className="font-mono text-xs text-slate-500 mr-1.5 shrink-0">
                        {activeCostCenters[0].code}
                      </span>
                      <span className="font-medium truncate">{activeCostCenters[0].name}</span>
                    </div>
                  ) : (
                    <select
                      id="entry-cc"
                      value={costCenterId}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        setCostCenterId(nextId);
                        const cc = activeCostCenters.find((c) => c.id === nextId);
                        if (cc?.category && cc.category !== 'Geral') {
                          if (knownCategories.has(cc.category)) {
                            setIsCustomCategory(false);
                            setCostCategory(cc.category);
                            setCustomCategory('');
                          } else {
                            setIsCustomCategory(true);
                            setCostCategory(CUSTOM_CATEGORY_VALUE);
                            setCustomCategory(cc.category);
                          }
                        }
                      }}
                      className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
                    >
                      {activeCostCenters.map((cc) => (
                        <option key={cc.id} value={cc.id}>
                          {cc.code} — {cc.name}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <div>
                  <CostCategoryField
                    id="entry-category"
                    label="Natureza / Categoria de Custo"
                    selectedValue={costCategory}
                    isCustom={isCustomCategory}
                    customValue={customCategory}
                    customCategories={customCategories}
                    onSelectChange={(val) => {
                      if (val === CUSTOM_CATEGORY_VALUE) {
                        setIsCustomCategory(true);
                        setCostCategory(CUSTOM_CATEGORY_VALUE);
                      } else {
                        setIsCustomCategory(false);
                        setCostCategory(val);
                        setCustomCategory('');
                      }
                    }}
                    onCustomValueChange={setCustomCategory}
                    onQuickSaveCustom={(cat) => {
                      onAddCustomCategory?.(cat);
                    }}
                    onOpenSettings={
                      onOpenSettings
                        ? () => {
                            onClose();
                            onOpenSettings();
                          }
                        : undefined
                    }
                  />
                </div>
              </div>

              {obraPreview && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
                  <div>
                    <span className="block text-slate-500">Valor Global do Contrato</span>
                    <strong className="mt-0.5 block font-mono text-xs text-slate-900 tabular-nums">
                      {formatCurrency(obraPreview.valorContrato)}
                    </strong>
                    <span className="block text-xs text-slate-500">Inalterado por custos</span>
                  </div>
                  <div>
                    <span className="block text-slate-500">Valor Previsto</span>
                    <strong className="mt-0.5 block font-mono text-xs text-blue-700 tabular-nums">
                      {formatCurrency(obraPreview.projectedPrevisto)}
                    </strong>
                    {type === 'custo_previsto' && obraPreview.draftAmount > 0 ? (
                      <span className="block font-mono text-xs text-blue-600">
                        +{formatCurrency(obraPreview.draftAmount)} neste item
                      </span>
                    ) : (
                      <span className="block text-xs text-slate-500">
                        Custos previstos
                      </span>
                    )}
                  </div>
                  <div>
                    <span className="block text-slate-500">Desembolso</span>
                    <strong className="mt-0.5 block font-mono text-xs text-slate-950 tabular-nums">
                      {formatCurrency(obraPreview.projectedGasto)}
                    </strong>
                    {type === 'custo_realizado' && obraPreview.draftAmount > 0 ? (
                      <span className="block font-mono text-xs text-amber-700">
                        +{formatCurrency(obraPreview.draftAmount)} neste item
                      </span>
                    ) : (
                      <span className="block text-xs text-slate-500">Custos realizados</span>
                    )}
                  </div>
                  <div>
                    <span className="block text-slate-500">Saldo (Prev. − Gasto)</span>
                    <strong
                      className={`mt-0.5 block font-mono text-xs tabular-nums ${
                        obraPreview.projectedSaldoMeta >= 0 ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {formatSignedCurrency(obraPreview.projectedSaldoMeta)}
                    </strong>
                    <span className="block text-xs text-slate-500">
                      {obraPreview.projectedSaldoMeta >= 0 ? 'Dentro do previsto' : 'Acima do previsto'}
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}

          <div>
            <label htmlFor="entry-desc" className="block text-xs font-medium text-slate-700 mb-1.5">
              {type === 'receita'
                ? 'Descrição da Medição / Recebimento'
                : type === 'custo_previsto'
                ? 'Discriminação do Valor Previsto (Custo Planejado)'
                : 'Discriminação do Desembolso (Custo Realizado)'}
            </label>
            <input
              id="entry-desc"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={
                type === 'receita'
                  ? 'Ex: Medição 03 — Instalações e Acabamento'
                  : 'Ex: Aço CA-50 10mm, Concreto FCK 30 MPa, Diária retroescavadeira...'
              }
              className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
            />
          </div>

          {type !== 'receita' ? (
            <div className="space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label htmlFor="entry-qty" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Quantidade
                  </label>
                  <input
                    id="entry-qty"
                    type="number"
                    step="any"
                    min="0.0001"
                    value={quantity}
                    onChange={(e) => handleQuantityChange(e.target.value)}
                    placeholder="1"
                    className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm font-mono tabular-nums text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
                  />
                </div>
                <div>
                  <label htmlFor="entry-unit" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Unidade
                  </label>
                  <input
                    id="entry-unit"
                    type="text"
                    list="entry-unit-options"
                    maxLength={24}
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    placeholder="un, kg, m²..."
                    className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm font-mono text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
                  />
                  <datalist id="entry-unit-options">
                    {ENTRY_UNITS.map((u) => (
                      <option key={u} value={u} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label htmlFor="entry-unit-price" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Valor Unit. (R$)
                  </label>
                  <input
                    id="entry-unit-price"
                    type="number"
                    step="0.01"
                    min="0"
                    value={unitPrice}
                    onChange={(e) => handleUnitPriceChange(e.target.value)}
                    placeholder="0.00"
                    className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm font-mono tabular-nums text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
                  />
                </div>
                <div>
                  <label htmlFor="entry-amount" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Valor Total (R$)
                  </label>
                  <input
                    id="entry-amount"
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={amount}
                    onChange={(e) => handleAmountChange(e.target.value)}
                    placeholder="0.00"
                    className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm font-mono tabular-nums font-semibold text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                <div>
                  <label htmlFor="entry-date" className="block text-xs font-medium text-slate-700 mb-1.5">
                    {type === 'custo_previsto' ? 'Data da previsão' : 'Data do documento'}
                  </label>
                  <input
                    id="entry-date"
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm font-mono text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
                  />
                </div>
                {Number(quantity) > 0 && Number(amount) > 0 && (
                  <div className="h-10 sm:mt-5 flex items-center rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs text-slate-600 font-mono tabular-nums truncate">
                    {formatQuantity(Number(quantity))} {unit.trim() || 'un'} ×{' '}
                    {formatCurrency(
                      unitPrice.trim() !== '' && Number(unitPrice) >= 0
                        ? Number(unitPrice)
                        : Number(amount) / Number(quantity)
                    )}{' '}
                    ={' '}
                    <strong className="ml-1 text-slate-900">
                      {formatCurrency(Number(amount))}
                    </strong>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="entry-amount" className="block text-xs font-medium text-slate-700 mb-1.5">
                  {type === 'receita' ? (initialEntry ? 'Valor original da medição' : 'Valor líquido da NF (R$)') : 'Valor (R$)'}
                </label>
                <input
                  id="entry-amount"
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={amount}
                  onChange={(e) => handleAmountChange(e.target.value)}
                  placeholder="45000.00"
                  className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm font-mono tabular-nums text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
                />
              </div>
              {type === 'receita' && <label className="block text-xs font-medium text-slate-700">
                VALOR EFETIVAMENTE RECEBIDO
                <input type="number" min="0" step="0.01" value={received} onChange={event => setReceived(event.target.value)} placeholder="0,00" required={status === 'Pago'} className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"/>
                <span className="mt-1 block text-xs font-normal text-slate-500">Para recebimento parcial, informe o valor recebido e mantenha a NF pendente.</span>
              </label>}
              <div>
                <label htmlFor="entry-date" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Data de emissão / documento
                </label>
                <input
                  id="entry-date"
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm font-mono text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
                />
              </div>
            </div>
          )}

          <div className="rounded-lg border border-slate-200 p-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="text-xs font-semibold">Competência / mês de referência<input type="date" value={competence} onChange={e=>setCompetence(e.target.value)} required className="mt-1 block w-full rounded border p-2"/></label>
            {type!=='custo_previsto'&&status!=='Reservado'&&<label className="text-xs font-semibold">Vencimento<input type="date" value={due} onChange={e=>setDue(e.target.value)} required={status!=='Pago'} className="mt-1 block w-full rounded border p-2"/></label>}
            {type!=='custo_previsto'&&status!=='Reservado'&&<label className="text-xs font-semibold">Data efetiva da baixa (recebido / pago)<input type="date" value={settlement} onChange={e=>setSettlement(e.target.value)} required={status==='Pago'||type==='receita'&&Number(received)>0} className="mt-1 block w-full rounded border p-2"/></label>}
            {type!=='custo_previsto' && settlement && (status==='Pago'||Number(received)>0) && year!=='all' && settlement.slice(0,4)!==year && <p role="status" className="sm:col-span-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">A data de baixa coloca este lançamento em {settlement.slice(0,4)}. Ele não aparecerá no caixa de {year}.</p>}
            {type==='receita'&&initialEntry&&<label className="text-xs font-semibold">Valor líquido previsto (após retenções)<input type="number" min="0" step="0.01" value={expectedNet} onChange={e=>setExpectedNet(e.target.value)} placeholder="Se desconhecido, deixe em branco" className="mt-1 block w-full rounded border p-2"/></label>}
            <p className="sm:col-span-2 text-xs text-slate-500">Competência identifica a origem do documento. A baixa registra o pagamento ou recebimento. O histórico inclui todos os anos.</p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-1">
              <label htmlFor="entry-doc" className="block text-xs font-medium text-slate-700 mb-1.5">
                Documento / NF
              </label>
              <input
                id="entry-doc"
                type="text"
                value={documentNumber}
                onChange={(e) => setDocumentNumber(e.target.value)}
                placeholder="NF-9021"
                className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm font-mono text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
              />
            </div>
            <div className="sm:col-span-1">
              <label htmlFor="entry-party" className="block text-xs font-medium text-slate-700 mb-1.5">
                {type === 'receita' ? 'Pagador / Cliente' : 'Fornecedor'}
              </label>
              <input
                id="entry-party"
                type="text"
                value={supplierOrClient}
                onChange={(e) => setSupplierOrClient(e.target.value)}
                placeholder="Nome da empresa"
                className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
              />
            </div>
            <div className="sm:col-span-1">
              <label htmlFor="entry-status" className="block text-xs font-medium text-slate-700 mb-1.5">
                {type === 'receita'
                  ? 'Status do Recebimento'
                  : type === 'custo_previsto'
                  ? 'Tipo de Custo'
                  : 'Situação do Gasto'}
              </label>
              {type === 'custo_previsto' ? (
                <div
                  id="entry-status"
                  className="h-10 flex items-center rounded-lg border border-blue-200 bg-blue-50/70 px-3 text-xs font-medium text-blue-800 whitespace-nowrap"
                >
                  Custo Previsto
                </div>
              ) : (
                <select
                  id="entry-status"
                  disabled={reserveLocked}
                  value={status}
                  onChange={(e) => setStatus(e.target.value as LancamentoPaymentStatus)}
                  className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
                >
                  <option value="Pago">
                    {type === 'receita' ? 'Recebida (quitada)' : 'Pago (Quitado)'}
                  </option>
                  <option value="Pendente">
                    {type === 'receita' ? 'Pendente (A Receber)' : 'Pendente (a desembolsar)'}
                  </option>
                  {type==='custo_realizado'&&<option value="Reservado">Reservado no caixa — encargos</option>}
                </select>
              )}
            </div>
          </div>

          {status==='Reservado'&&<div className="rounded-lg border border-blue-200 bg-blue-50 p-4 space-y-3"><h3 className="font-semibold">Provisionamento de encargos</h3><p className="text-xs text-slate-700">Não é pagamento nem conta a pagar. O valor original permanece no histórico; a liberação exige data e referência do documento de pagamento ou conciliação.</p>{!reserveData?<label className="grid gap-1 text-sm">Tipo de encargo<select className="rounded border p-2" value={reserveKind} onChange={e=>setReserveKind(e.target.value as typeof reserveKind)}><option value="vacation">Encargos sobre férias</option><option value="bonus">Encargos sobre 13º salário</option></select></label>:<>{(['vacation','bonus'] as const).filter(k=>reserveData[k==='vacation'?'vacationCents':'bonusCents']>0).map(k=>{const dateKey=k==='vacation'?'vacationReleasedOn':'bonusReleasedOn',refKey=k==='vacation'?'vacationReference':'bonusReference';return <div key={k} className="grid gap-2 rounded border bg-white p-3 sm:grid-cols-2"><strong className="sm:col-span-2 text-sm">{k==='vacation'?'Encargos de férias':'Encargos de 13º'} — {formatCurrency(reserveData[k==='vacation'?'vacationCents':'bonusCents']/100)}</strong><label className="text-xs">Data de liberação (se conciliado)<input className="block w-full rounded border p-2" type="date" value={reserveData[dateKey]||''} onChange={e=>setReserveData({...reserveData,[dateKey]:e.target.value||undefined})}/></label><label className="text-xs">Documento / referência da liberação<input className="block w-full rounded border p-2" maxLength={160} value={reserveData[refKey]||''} onChange={e=>setReserveData({...reserveData,[refKey]:e.target.value||undefined})}/></label></div>})}<p className="text-sm font-semibold">Saldo reservado: {formatCurrency(reserveAmounts({amount:Number(amount),reserveBreakdown:reserveData}).remaining/100)}</p></>}</div>}
          <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-10 items-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting || (type !== 'receita' && activeCostCenters.length === 0)}
              className={`inline-flex h-10 items-center rounded-lg px-4 text-sm font-medium text-white disabled:opacity-60 whitespace-nowrap shrink-0 ${
                type === 'receita'
                  ? 'bg-emerald-700 hover:bg-emerald-800'
                  : 'bg-blue-700 hover:bg-blue-800'
              }`}
            >
              {submitting
                ? 'Lançando...'
                : type === 'receita'
                ? 'Registrar Receita'
                : type === 'custo_previsto'
                ? 'Registrar Valor Previsto'
                : 'Registrar Desembolso'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface ConfirmModalProps {
  isOpen: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  onCancel: () => void;
  onConfirm: () => Promise<void>;
}

export function ConfirmModal({
  isOpen,
  title,
  message,
  confirmLabel,
  onCancel,
  onConfirm,
}: ConfirmModalProps) {
  const [busy, setBusy] = useState(false);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
    >
      <div className="tab-panel-enter w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl space-y-4">
        <h2 id="confirm-modal-title" className="text-base font-semibold text-slate-900">
          {title}
        </h2>
        <p className="text-sm text-slate-600 leading-relaxed">{message}</p>
        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex h-10 items-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await onConfirm();
              } finally {
                setBusy(false);
              }
            }}
            className="inline-flex h-10 items-center rounded-lg bg-rose-600 px-4 text-sm font-medium text-white hover:bg-rose-700 disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            {busy ? 'Processando...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

