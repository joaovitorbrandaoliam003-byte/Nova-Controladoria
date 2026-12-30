import {isTaxProvisionEntry} from './utils/cashProjection';
import {isAdvance} from './utils/advances';
import {docKey} from './utils/operation';
import {OperationContext,useOperations} from './components/OperationPanel';
import { RegistrationYearContext, FinancialYearContext, currentFinancialYear } from './components/FinancialYear';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart2,
  Target,
  Wallet,
  ClipboardCheck,
  Users,
  ListChecks,
  ChevronDown,
  Calculator,
  Building2,
  Download,
  FileSpreadsheet,
  LayoutDashboard,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useAuth } from './contexts/AuthContext';
import { AuthScreen } from './components/AuthScreen';
import type {
  CentroCusto,
  Lancamento,
  LancamentoType,
  Obra,
  ObraStatus,
} from './types/construction';
import { planningClient } from './components/ManagementView';
import type { BudgetItem } from './utils/budgetIntake';
import { budgetAmount } from './utils/budgetIntake';
import { belongsToYear } from './utils/financialYear';
import { portfolioFinancialView } from './utils/portfolioFinancialView';
import { usePortfolioFinancialData } from './components/usePortfolioFinancialData';
import { computePortfolioKpiMetrics } from './utils/finance';
import {
  ApiRequestError,
  createCostCenter,
  createEntry,
  createObra,
  deleteCostCenter,
  deleteEntry,
  deleteObra,
  fetchObrasState,
  updateCostCenter,
  updateEntry,
  updateObra,
  type CreateEntryPayload,
  type CreateObraPayload,
} from './services/api';
import { PortfolioDashboard } from './components/PortfolioDashboard';
import { strategicLabels, type StrategicModule } from './utils/strategicMetrics';
import { ObraDashboard } from './components/ObraDashboard';
import { FinancialMovements } from './components/FinancialMovements';
import { GlobalLedgerView } from './components/GlobalLedgerView';
import { ExpenseReportsView } from './components/ExpenseReportsView';
import { SettingsView } from './components/SettingsView';
import { SupabaseSetupCard } from './components/SupabaseSetupCard';
import {
  addSavedCustomCategory,
  loadSavedCustomCategories,
  mergeCustomCostCategories,
  removeSavedCustomCategory,
  renameSavedCustomCategory,
} from './utils/customCategories';
import { exportSystemBackupToJson } from './utils/backup';
import {
  ConfirmModal,
  CostCenterModal,
  EntryModal,
  ObraModal,
} from './components/Modals';

type ActiveRoute =
  | { view: 'portfolio' }
  | { view: 'reports'; obraId?: string }
  | { view: 'ledger' }
  | { view: 'movements'; obraId?: string; nature?: string }
  | { view: 'cost-intelligence'; obraId?: string }
  | { view: 'strategic'; module: StrategicModule; obraId?: string }
  | { view: 'settings' }
  | { view: 'obra'; obraId: string };

export default function App() {
  const [financialYear,setFinancialYear]=useState(String(currentFinancialYear()));
  const { user, supabaseHost, initializing, signOut } = useAuth();
  const userId = user?.id;
  const [rawObras, setRawObras] = useState<Obra[]>([]);
  const obrasRevision = useRef(0);
  const setObras = useCallback<React.Dispatch<React.SetStateAction<Obra[]>>>(next => {
    obrasRevision.current += 1;
    setRawObras(next);
  }, []);
  const [approved, setApproved] = useState<Record<string, Record<string,number>>>({});
  const [budgetWarning, setBudgetWarning] = useState('');
  const allObras = useMemo(() => rawObras.map(o => ({...o, approvedBudget: approved[o.id]})), [rawObras, approved]);
  useEffect(() => {
    let live = true;
    if (!userId) { setApproved({}); setBudgetWarning(''); return; }
    const refresh = async () => {
      try {
        const db = await planningClient();
        const {data,error} = await db.from('obra_controle_orcamentario').select('*');
        if (error) throw error;
        const next: Record<string,Record<string,number>> = {};
        for (const row of data || []) {
          const value = row.vigente ?? (row.aprovacao === 'aprovado' ? row.revisado : null);
          if (value != null && Number.isFinite(Number(value)) && Number(value)>=0) (next[row.obra_id] ||= {})[row.natureza] = Number(value);
        }
        if (live) { setApproved(previous=>JSON.stringify(previous)===JSON.stringify(next)?previous:next); setBudgetWarning(''); }
      } catch { if (live) setBudgetWarning('Não foi possível consultar as revisões aprovadas. Confira a conexão e as permissões do orçamento.'); }
    };
    void refresh();
    window.addEventListener('budget-control-updated', refresh);
    return () => { live = false; window.removeEventListener('budget-control-updated', refresh); };
  }, [userId]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [schemaSetupMessage, setSchemaSetupMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState('');
  const [route, setRoute] = useState<ActiveRoute>({ view: 'portfolio' });
  const obras = useMemo(() => allObras.filter(o => belongsToYear(o,financialYear)),[allObras,financialYear]);
  const operations=useOperations(obras);
  const data = usePortfolioFinancialData(obras, route.view);
  const annualWorks = useMemo(() => obras.map(obra => {
    const view = portfolioFinancialView(obra, data.cashRows.filter(r => r.obra_id === obra.id), data.fiscalRows, true);
    return {obra, view, balance: computePortfolioKpiMetrics([view]).caixaReal};
  }), [obras, data.cashRows, data.fiscalRows]);
  const yearOptions = Array.from(new Set([currentFinancialYear(),currentFinancialYear()+1,...allObras.map(o=>o.registrationYear??Number(o.startDate.slice(0,4))),...(financialYear==='all'?[]:[Number(financialYear)])])).sort((a,b)=>b-a).map(y=><option key={y} value={y}>{y}</option>);
  function changeYear(next: string) {
    setFinancialYear(next);
    setRoute({view:'portfolio'});
    setMobileMenuOpen(false);
  }

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [strategyOpen, setStrategyOpen] = useState(() => {
    try { return window.localStorage.getItem('projetele_strategy_collapsed') !== '1'; }
    catch { return true; }
  });
  const toggleStrategy = () => {
    setStrategyOpen(!strategyOpen);
    try { window.localStorage.setItem('projetele_strategy_collapsed', strategyOpen ? '1' : '0'); }
    catch { /* Keep the current choice in memory. */ }
  };
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('projetele_sidebar_collapsed') === '1';
    } catch {
      return false;
    }
  });
  const [savedCustomCategories, setSavedCustomCategories] = useState<string[]>([]);
  const [sidebarBackupFeedback, setSidebarBackupFeedback] = useState('');

  const toggleSidebarCollapsed = useCallback(() => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('projetele_sidebar_collapsed', next ? '1' : '0');
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  // Modal states
  const [obraModalOpen, setObraModalOpen] = useState(false);
  const [editingObra, setEditingObra] = useState<Obra | null>(null);

  const [ccModalOpen, setCcModalOpen] = useState(false);
  const [editingCc, setEditingCc] = useState<CentroCusto | null>(null);
  const [ccTargetObraId, setCcTargetObraId] = useState<string | null>(null);

  const [entryModalOpen, setEntryModalOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<Lancamento | null>(null);
  const [entryDefaults, setEntryDefaults] = useState<{
    obraId?: string | null;
    ccId: string | null;
    type: LancamentoType;
  }>({ obraId: null, ccId: null, type: 'custo_realizado' });

  const [confirmState, setConfirmState] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    confirmLabel: string;
    onConfirm: () => Promise<void>;
  } | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const state = await fetchObrasState();
      if (state.schemaSetupRequired) {
        setObras([]);
        setSchemaSetupMessage(
          state.setupMessage ||
            'Tabelas não encontradas no Supabase. Execute o script supabase/setup_completo.sql no SQL Editor do Supabase.'
        );
      } else {
        setSchemaSetupMessage(null);
        setObras(state.obras);
      }
    } catch (err) {
      if (
        err instanceof ApiRequestError &&
        (err.code === 'SUPABASE_SCHEMA_MISSING' || err.code === 'SUPABASE_PERMISSION_DENIED')
      ) {
        setObras([]);
        setSchemaSetupMessage(err.message);
      } else {
        setLoadError(
          err instanceof Error
            ? err.message
            : 'Não foi possível carregar os dados das obras.'
        );
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!userId) {
      setObras([]);
      setSavedCustomCategories([]);
      setSchemaSetupMessage(null);
      setLoadError('');
      setLoading(false);
      setRoute({ view: 'portfolio' });
      return;
    }
    setSavedCustomCategories(loadSavedCustomCategories(userId));
    loadData();
  }, [userId, loadData]);

  // Reconcile writes made by another tab, user, or through the database without
  // clearing the current view or overwriting a more recent local mutation.
  useEffect(() => {
    if (!userId) return;
    let active = true;
    let inFlight = false;
    const refresh = async () => {
      if (!active || inFlight || document.visibilityState !== 'visible') return;
      inFlight = true;
      const revision = obrasRevision.current;
      try {
        const state = await fetchObrasState();
        if (active && revision === obrasRevision.current && !state.schemaSetupRequired) {
          setObras(previous => JSON.stringify(previous) === JSON.stringify(state.obras) ? previous : state.obras);
        }
      } catch {
        // Keep the last confirmed data on a transient network failure.
      } finally {
        inFlight = false;
      }
    };
    const timer = window.setInterval(() => void refresh(), 60000);
    const sync = () => { void refresh(); };
    document.addEventListener('visibilitychange', sync);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', sync);
    };
  }, [userId, setObras]);

  const mergedCustomCategories = useMemo(
    () => mergeCustomCostCategories(obras, savedCustomCategories),
    [obras, savedCustomCategories]
  );

  const handleAddCustomCategory = useCallback(
    (name: string) => {
      setSavedCustomCategories(addSavedCustomCategory(user?.id, name));
    },
    [user?.id]
  );

  const handleRemoveCustomCategory = useCallback(
    (name: string) => {
      setSavedCustomCategories(removeSavedCustomCategory(user?.id, name));
    },
    [user?.id]
  );

  const handleRenameCustomCategory = useCallback(
    (oldName: string, newName: string) => {
      setSavedCustomCategories(renameSavedCustomCategory(user?.id, oldName, newName));
    },
    [user?.id]
  );

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [route]);

  const activeObra = useMemo(() => {
    if (route.view === 'cost-intelligence' || route.view === 'strategic') return obras.find(o => o.id === route.obraId) ?? obras[0] ?? null;
    if (route.view !== 'obra') return null;
    return obras.find((o) => o.id === route.obraId) ?? null;
  }, [obras, route]);

  const ccModalObra = useMemo(() => {
    if (ccTargetObraId) {
      return obras.find((o) => o.id === ccTargetObraId) ?? activeObra;
    }
    return activeObra;
  }, [ccTargetObraId, obras, activeObra]);

  const replaceObraInState = (updated: Obra) => {
    setObras((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
  };

  const budgetDraftObra = useRef<Obra | null>(null);
  const handleSaveObra = async (
    payload: CreateObraPayload,
    editingId?: string,
    budget: BudgetItem[] = []
  ) => {
    setActionError('');
    if (editingId) {
      const { costCenters: ccPayloads, ...obraFields } = payload;
      let updated = await updateObra(editingId, obraFields);
      const singleCcPayload = ccPayloads?.[0];
      if (singleCcPayload && updated.costCenters.length <= 1) {
        const existingCc = updated.costCenters[0];
        if (existingCc) {
          updated = await updateCostCenter(editingId, existingCc.id, {
            code: singleCcPayload.code,
            name: singleCcPayload.name,
            category: singleCcPayload.category,
            plannedBudget: 0,
          });
        } else {
          updated = await createCostCenter(editingId, singleCcPayload);
        }
      }
      replaceObraInState(updated);
      if(updated.registrationYear && financialYear!=='all') setFinancialYear(String(updated.registrationYear));
    } else {
      const pending = budgetDraftObra.current;
      let created = pending?.code === payload.code ? pending : await createObra(payload);
      if (budget.length) {
        budgetDraftObra.current = created;
        setObras(prev => [created, ...prev.filter(o => o.id !== created.id)]);
        const center = created.costCenters[0];
        if (!center) throw new Error('A obra foi criada. Falta um centro de custo para salvar o orçamento.');
        const db = await planningClient();
        const rows = budget.map((item, index) => ({
          id: created.id + '-orcamento-inicial-' + (index + 1),
          obra_id: created.id, cost_center_id: center.id, cost_category: item.category.trim(),
          type: 'custo_previsto', entry_date: payload.startDate, description: item.category.trim(),
          amount: budgetAmount(item.amount), status: 'Previsto',
        }));
        const {error} = await db.from('lancamentos').upsert(rows,{onConflict:'id',ignoreDuplicates:true});
        if(error) throw new Error('Obra criada. Orçamento ainda não salvo: ' + error.message + '. Tente salvar novamente.');
        const state = await fetchObrasState();
        created = state.obras.find(o => o.id === created.id) ?? created;
        if(rows.some(row=>!created.lancamentos.some(entry=>entry.id===row.id)))throw new Error('A obra foi criada, mas a atualização do orçamento ainda não foi confirmada.');
      }
      budgetDraftObra.current = null;
      setObras(prev => [created, ...prev.filter(o => o.id !== created.id)]);
      if(created.registrationYear) setFinancialYear(String(created.registrationYear));
      setRoute({ view: 'obra', obraId: created.id });
    }
  };

  const handleStatusChange = async (obraId: string, status: ObraStatus) => {
    setActionError('');
    try {
      const updated = await updateObra(obraId, { status });
      replaceObraInState(updated);
    } catch (err) {
      if (
        err instanceof ApiRequestError &&
        (err.code === 'SUPABASE_SCHEMA_MISSING' || err.code === 'SUPABASE_PERMISSION_DENIED')
      ) {
        setSchemaSetupMessage(err.message);
        return;
      }
      setActionError(
        err instanceof Error ? err.message : 'Erro ao atualizar status da obra.'
      );
    }
  };

  const handleSaveCostCenter = async (
    payload: Omit<CentroCusto, 'id'>,
    editingCcId?: string
  ) => {
    const targetObra = ccModalObra;
    if (!targetObra) return;
    setActionError('');
    if (editingCcId) {
      const updated = await updateCostCenter(targetObra.id, editingCcId, payload);
      replaceObraInState(updated);
    } else {
      const updated = await createCostCenter(targetObra.id, payload);
      replaceObraInState(updated);
    }
  };

  const handleSaveEntry = async (
    payload: CreateEntryPayload,
    editingEntryId?: string,
    targetObraId?: string
  ) => {
    const obraId = targetObraId || entryDefaults.obraId || activeObra?.id;
    if (!obraId) return;
    setActionError('');
    if(!editingEntryId && payload.type==='receita'){
      const key=docKey(payload.documentNumber||'');
      if(obras.find(o=>o.id===obraId)?.lancamentos.some(l=>l.type==='receita'&&docKey(l.documentNumber||'')===key) ||
         data.cashRows.some(r=>r.obra_id===obraId && Number(r.credito)>0 && !isAdvance(r) && docKey(r.documento||'')===key)){
        throw new Error('Esta NF já aparece na obra. Confira a medição ou a baixa existente antes de lançar.');
      }
    }
    if (editingEntryId) {
      const updated = await updateEntry(obraId, editingEntryId, payload);
      replaceObraInState(updated);
    } else {
      const updated = await createEntry(obraId, payload);
      replaceObraInState(updated);
    }
  };

  const handleToggleEntryStatus = async (obraId: string, entry: Lancamento) => {
    if (entry.type === 'custo_previsto' || isTaxProvisionEntry(entry)) return;
    setActionError('');
    try {
      const nextStatus = entry.status === 'Pago' ? 'Pendente' : 'Pago';
      const original=obras.find(o=>o.id===obraId)?.lancamentos.find(l=>l.id===entry.id);
      if(!original) return;
      if(nextStatus==='Pago'){
        setEditingEntry(original);
        setEntryDefaults({obraId,ccId:original.costCenterId,type:original.type});
        setEntryModalOpen(true);
        return;
      }
      const updated = await updateEntry(obraId, entry.id, { status: nextStatus,settlementDate:null });
      replaceObraInState(updated);
    } catch (err) {
      if (
        err instanceof ApiRequestError &&
        (err.code === 'SUPABASE_SCHEMA_MISSING' || err.code === 'SUPABASE_PERMISSION_DENIED')
      ) {
        setSchemaSetupMessage(err.message);
        return;
      }
      setActionError(
        err instanceof Error ? err.message : 'Erro ao atualizar situação do lançamento.'
      );
    }
  };

  const openEntryModal = (
    type: LancamentoType,
    targetObraId?: string,
    targetCcId?: string | null
  ) => {
    const resolvedObra =
      (targetObraId ? obras.find((o) => o.id === targetObraId) : undefined) ??
      activeObra ??
      obras[0];
    setEditingEntry(null);
    setEntryDefaults({
      obraId: resolvedObra?.id ?? null,
      ccId:
        type === 'receita'
          ? null
          : targetCcId !== undefined
          ? targetCcId
          : resolvedObra?.costCenters[0]?.id ?? null,
      type,
    });
    setEntryModalOpen(true);
  };

  const nextObraCode = useMemo(() => {
    const maxNum = allObras.reduce((max, o) => {
      const m = /(\d+)$/.exec(o.code);
      return m ? Math.max(max, Number(m[1])) : max;
    }, 0);
    return `OBR-${String(maxNum + 1).padStart(3, '0')}`;
  }, [allObras]);

  const nextCcCode = useMemo(() => {
    const ccs = ccModalObra?.costCenters ?? [];
    const maxNum = ccs.reduce((max, cc) => {
      const m = /(\d+)$/.exec(cc.code);
      return m ? Math.max(max, Number(m[1])) : max;
    }, 0);
    return `CC-${String(maxNum + 1).padStart(2, '0')}`;
  }, [ccModalObra]);

  const userInitials = useMemo(() => {
    if (!user?.name) return 'CP';
    const parts = user.name.trim().split(/\s+/);
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  }, [user]);

  const renderSidebarContent = (collapsed: boolean) => (
    <div className="flex h-full flex-col bg-[#101B31] text-slate-100">
      <div
        className={`flex h-16 items-center border-b border-white/[0.08] ${
          collapsed ? 'justify-center px-2' : 'justify-between px-4'
        }`}
      >
        <button
          type="button"
          onClick={() => {
            if (collapsed) {
              toggleSidebarCollapsed();
            } else {
              setRoute({ view: 'portfolio' });
              setMobileMenuOpen(false);
            }
          }}
          title={collapsed ? 'Expandir menu lateral' : 'Controladoria Projetele'}
          className="inline-flex items-center gap-2.5 font-display text-[15px] font-bold tracking-tight text-white whitespace-nowrap min-w-0"
        >
          <span className="h-7 w-7 rounded-md bg-blue-600 flex items-center justify-center font-mono text-[11px] font-bold text-white shrink-0">
            CP
          </span>
          {!collapsed && <span className="truncate">Controladoria Projetele</span>}
        </button>

        {!collapsed && (
          <>
            <button
              type="button"
              onClick={toggleSidebarCollapsed}
              aria-label="Recolher menu lateral"
              title="Recolher menu lateral"
              className="hidden lg:inline-flex rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white transition-colors shrink-0"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Fechar menu lateral"
              className="lg:hidden rounded-lg p-1.5 text-slate-400 hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          </>
        )}
      </div>

      <nav
        className={`flex-1 overflow-y-auto py-5 space-y-6 ${collapsed ? 'px-2' : 'px-3'}`}
        aria-label="Navegação principal"
      >
        <div className="space-y-1">
          <button
            type="button"
            title="Visão Geral"
            onClick={() => {
              setRoute({ view: 'portfolio' });
              setMobileMenuOpen(false);
            }}
            className={`w-full flex items-center rounded-lg py-2.5 text-sm font-medium transition-colors duration-150 whitespace-nowrap ${
              collapsed ? 'justify-center px-0' : 'justify-between gap-2.5 px-3'
            } ${
              route.view === 'portfolio'
                ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-lg shadow-blue-950/20'
                : 'text-slate-300 hover:bg-white/[0.06] hover:text-white'
            }`}
          >
            <span className="inline-flex items-center gap-2.5">
              <LayoutDashboard className="h-4 w-4 shrink-0" />
              {!collapsed && <span>Visão Geral</span>}
            </span>
            {!collapsed && obras.length > 0 && (
              <span
                className={`font-mono text-xs tabular-nums ${
                  route.view === 'portfolio' ? 'text-blue-100' : 'text-slate-400'
                }`}
              >
                {annualWorks.length}
              </span>
            )}
          </button>

          <button
            type="button"
            title="Relatórios Gerenciais"
            onClick={() => {
              setRoute({ view: 'reports' });
              setMobileMenuOpen(false);
            }}
            className={`w-full flex items-center rounded-lg py-2.5 text-sm font-medium transition-colors duration-150 whitespace-nowrap ${
              collapsed ? 'justify-center px-0' : 'gap-2.5 px-3'
            } ${
              route.view === 'reports'
                ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-lg shadow-blue-950/20'
                : 'text-slate-300 hover:bg-white/[0.06] hover:text-white'
            }`}
          >
            <BarChart2 className="h-4 w-4 shrink-0" />
            {!collapsed && <span>Relatórios Gerenciais</span>}
          </button>

          <button
            type="button"
            title="Lançamentos"
            onClick={() => {
              setRoute({ view: 'ledger' });
              setMobileMenuOpen(false);
            }}
            className={`w-full flex items-center rounded-lg py-2.5 text-sm font-medium transition-colors duration-150 whitespace-nowrap ${
              collapsed ? 'justify-center px-0' : 'gap-2.5 px-3'
            } ${
              route.view === 'ledger'
                ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-lg shadow-blue-950/20'
                : 'text-slate-300 hover:bg-white/[0.06] hover:text-white'
            }`}
          >
            <FileSpreadsheet className="h-4 w-4 shrink-0" />
            {!collapsed && <span>Lançamentos</span>}
          </button>

          <button
            type="button"
            title="Movimentações Financeiras"
            onClick={() => {
              setRoute({ view: 'movements', obraId: activeObra?.id });
              setMobileMenuOpen(false);
            }}
            className={`w-full flex items-center rounded-lg py-2.5 text-sm font-medium transition-colors duration-150 ${collapsed ? 'justify-center px-0' : 'gap-2.5 px-3'} ${route.view === 'movements' ? 'bg-blue-600 text-white' : 'text-slate-300 hover:bg-white/[0.06] hover:text-white'}`}
          >
            <FileSpreadsheet className="h-4 w-4 shrink-0" />
            {!collapsed && <span>Movimentações Financeiras</span>}
          </button>

          <button type="button" onClick={toggleStrategy} aria-expanded={strategyOpen}
            aria-label={strategyOpen ? 'Recolher Gestão estratégica' : 'Expandir Gestão estratégica'}
            title={strategyOpen ? 'Recolher Gestão estratégica' : 'Expandir Gestão estratégica'}
            className={`mt-3 flex w-full items-center rounded-lg border-t border-slate-700/60 py-2.5 text-[11px] font-semibold uppercase tracking-wider hover:bg-white/[0.06] hover:text-white focus-visible:ring-2 focus-visible:ring-blue-400 ${collapsed ? 'justify-center' : 'justify-between px-3'} ${!strategyOpen && (route.view === 'strategic' || route.view === 'cost-intelligence') ? 'bg-blue-500/15 text-blue-200' : 'text-slate-300'}`}>
            {!collapsed && <span>Gestão estratégica</span>}
            <ChevronDown aria-hidden="true" className={`h-4 w-4 shrink-0 transition-transform ${strategyOpen ? '' : '-rotate-90'}`} />
          </button>
          {strategyOpen && <div className="space-y-1">
          {([{module:'controllership',icon:Calculator},{module:'treasury',icon:Wallet}] as const).map(({module,icon:Icon})=><button key={module} type="button" title={strategicLabels[module]} aria-current={route.view==='strategic'&&route.module===module?'page':undefined} onClick={()=>{setRoute({view:'strategic',module,obraId:activeObra?.id??obras[0]?.id});setMobileMenuOpen(false);}} className={`w-full flex items-center rounded-lg py-2.5 text-sm font-medium transition-colors duration-150 ${collapsed?'justify-center px-0':'gap-2.5 px-3'} ${route.view==='strategic'&&route.module===module?'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-lg shadow-blue-950/20':'text-slate-300 hover:bg-white/[0.06] hover:text-white'}`}><Icon className="h-4 w-4 shrink-0"/>{!collapsed&&<span>{strategicLabels[module]}</span>}</button>)}
          <button
            type="button"
            title="Inteligência de Custos"
            aria-current={route.view === 'cost-intelligence' ? 'page' : undefined}
            onClick={() => {
              setRoute({ view: 'cost-intelligence', obraId: activeObra?.id ?? obras[0]?.id });
              setMobileMenuOpen(false);
            }}
            className={`w-full flex items-center rounded-lg py-2.5 text-sm font-medium transition-colors duration-150 ${collapsed ? 'justify-center px-0' : 'gap-2.5 px-3'} ${route.view === 'cost-intelligence' ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-lg shadow-blue-950/20' : 'text-slate-300 hover:bg-white/[0.06] hover:text-white'}`}
          >
            <Target className="h-4 w-4 shrink-0" />
            {!collapsed && <span>Inteligência de Custos</span>}
          </button>

          {([{module:'audit',icon:ClipboardCheck},{module:'suppliers',icon:Users},{module:'performance',icon:ListChecks}] as const).map(({module,icon:Icon})=><button key={module} type="button" title={strategicLabels[module]} aria-current={route.view==='strategic'&&route.module===module?'page':undefined} onClick={()=>{setRoute({view:'strategic',module,obraId:activeObra?.id??obras[0]?.id});setMobileMenuOpen(false);}} className={`w-full flex items-center rounded-lg py-2.5 text-sm font-medium transition-colors duration-150 ${collapsed?'justify-center px-0':'gap-2.5 px-3'} ${route.view==='strategic'&&route.module===module?'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-lg shadow-blue-950/20':'text-slate-300 hover:bg-white/[0.06] hover:text-white'}`}><Icon className="h-4 w-4 shrink-0"/>{!collapsed&&<span>{strategicLabels[module]}</span>}</button>)}
          </div>}
          <button
            type="button"
            title="Configurações"
            onClick={() => {
              setRoute({ view: 'settings' });
              setMobileMenuOpen(false);
            }}
            className={`w-full flex items-center rounded-lg py-2.5 text-sm font-medium transition-colors duration-150 whitespace-nowrap ${
              collapsed ? 'justify-center px-0' : 'gap-2.5 px-3'
            } ${
              route.view === 'settings'
                ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-lg shadow-blue-950/20'
                : 'text-slate-300 hover:bg-white/[0.06] hover:text-white'
            }`}
          >
            <SlidersHorizontal className="h-4 w-4 shrink-0" />
            {!collapsed && <span>Configurações</span>}
          </button>
        </div>

        <div>
          {!collapsed && <label className="block px-3 mb-3 text-xs text-slate-300">Ano da obra<select className="mt-1 w-full rounded-lg border border-slate-600 bg-slate-800 p-2 text-sm font-semibold text-white" value={financialYear} onChange={e=>changeYear(e.target.value)}>{yearOptions}<option value="all">Todos os anos</option></select></label>}
          <div
            className={`flex items-center mb-2 ${
              collapsed ? 'justify-center px-0' : 'justify-between px-3'
            }`}
          >
            {!collapsed && (
              <span className="text-xs font-semibold text-slate-400">
                Obras ({annualWorks.length})
              </span>
            )}
            <button
              type="button"
              onClick={() => {
                setEditingObra(null);
                setObraModalOpen(true);
                setMobileMenuOpen(false);
              }}
              aria-label="Nova Obra pelo menu"
              title="Nova Obra"
              className="rounded-md p-1.5 text-slate-400 hover:bg-white/10 hover:text-white transition-colors"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="space-y-1">
            {!collapsed && data.financialReady && !annualWorks.length && <p className="px-3 text-xs text-slate-400">Nenhuma obra cadastrada neste ano.</p>}
            {annualWorks.map(({obra, balance}) => {
              const isSelected =
                route.view === 'obra' && route.obraId === obra.id;
              const isLoss = balance < 0;
              const label = !data.financialReady ? '—' : isLoss ? 'Saldo −' : balance > 0 ? 'Saldo +' : 'Saldo 0';

              if (collapsed) {
                return (
                  <button
                    key={obra.id}
                    type="button"
                    title={`${obra.code} · ${obra.name} (${label})`}
                    onClick={() => {
                      setRoute({ view: 'obra', obraId: obra.id });
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex flex-col items-center justify-center rounded-lg py-2 px-1 transition-colors duration-150 ${
                      isSelected
                        ? 'bg-white/10 text-white ring-1 ring-white/15'
                        : 'text-slate-300 hover:bg-white/[0.06] hover:text-white'
                    }`}
                  >
                    <Building2
                      className={`h-4 w-4 ${!data.financialReady || !balance ? 'text-slate-400' : isLoss ? 'text-rose-400' : 'text-emerald-400'}`}
                    />
                    <span className="mt-1 font-mono text-[10px] leading-none text-slate-300 truncate max-w-full">
                      {obra.code.replace(/^OBR-?/, '')}
                    </span>
                  </button>
                );
              }

              return (
                <button
                  key={obra.id}
                  type="button"
                  onClick={() => {
                    setRoute({ view: 'obra', obraId: obra.id });
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full text-left rounded-lg px-3 py-2.5 transition-colors duration-150 ${
                    isSelected
                      ? 'bg-white/10 text-white ring-1 ring-white/15'
                      : 'text-slate-300 hover:bg-white/[0.06] hover:text-white'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2 min-w-0">
                      <Building2 className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                      <span className="text-xs font-medium truncate">
                        {obra.name}
                      </span>
                    </span>
                  </div>
                  <div className="mt-1 flex items-center justify-between pl-5.5 text-[11px]">
                    <span className="font-mono text-slate-400">{obra.code}</span>
                    <span
                      className={`inline-flex items-center gap-1 font-medium tabular-nums ${
                        !data.financialReady || !balance ? 'text-slate-400' : isLoss ? 'text-rose-400' : 'text-emerald-400'
                      }`}
                    >
                      {label}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </nav>

      <div className={`border-t border-white/[0.08] space-y-2 ${collapsed ? 'p-2' : 'p-3'}`}>
        {user && (
          <div
            title={`${user.name} (${user.email})`}
            className={`flex items-center rounded-lg bg-white/[0.05] ${
              collapsed ? 'justify-center p-1.5' : 'gap-2.5 px-3 py-2'
            }`}
          >
            <div className="h-8 w-8 rounded-md bg-slate-800 border border-slate-700 flex items-center justify-center font-mono text-[11px] font-bold text-slate-200 shrink-0">
              {userInitials}
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <div className="text-xs font-semibold text-white truncate">
                  {user.name}
                </div>
                <div className="text-[11px] text-slate-400 truncate">
                  {user.email}
                </div>
              </div>
            )}
          </div>
        )}

        <button
          type="button"
          data-testid="sidebar-backup-json-btn"
          title="Exportar Backup (JSON)"
          onClick={() => {
            try {
              exportSystemBackupToJson({
                obras: allObras,
                customCategories: mergedCustomCategories,
                user,
              });
              setSidebarBackupFeedback('Backup JSON baixado.');
              window.setTimeout(() => setSidebarBackupFeedback(''), 4000);
            } catch (err) {
              setActionError(
                err instanceof Error
                  ? err.message
                  : 'Não foi possível exportar o backup JSON.'
              );
            }
          }}
          className={`w-full flex items-center rounded-lg py-2 text-xs font-medium text-slate-300 hover:bg-white/[0.08] hover:text-white transition-colors ${
            collapsed ? 'justify-center px-0' : 'gap-2 px-3'
          }`}
        >
          <Download className="h-3.5 w-3.5 shrink-0" />
          {!collapsed && <span>Exportar Backup (JSON)</span>}
        </button>

        {!collapsed && sidebarBackupFeedback && (
          <p className="px-3 text-[11px] text-emerald-400">{sidebarBackupFeedback}</p>
        )}

        <button
          type="button"
          title="Sair da Conta"
          onClick={() => {
            setMobileMenuOpen(false);
            void signOut();
          }}
          className={`w-full flex items-center rounded-lg py-2 text-xs font-medium text-slate-300 hover:bg-rose-950/60 hover:text-rose-200 transition-colors ${
            collapsed ? 'justify-center px-0' : 'gap-2 px-3'
          }`}
        >
          <LogOut className="h-3.5 w-3.5 shrink-0" />
          {!collapsed && <span>Sair da Conta</span>}
        </button>
      </div>
    </div>
  );

  if (initializing) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F6F7F9] text-slate-600">
        <div className="text-sm font-medium">Verificando sessão...</div>
      </div>
    );
  }

  if (!user) {
    return <AuthScreen />;
  }

  return (
    <OperationContext.Provider value={operations}><RegistrationYearContext.Provider value={financialYear}><FinancialYearContext.Provider value="all"><div className="min-h-screen flex bg-[#EAF0F7] text-slate-900">
      {/* Desktop Sidebar */}
      <aside
        className={`no-print hidden lg:block sticky top-0 self-start h-dvh shrink-0 border-r border-slate-200/10 shadow-[8px_0_30px_rgba(15,23,42,0.08)] transition-[width] duration-300 ease-out overflow-hidden ${
          sidebarCollapsed ? 'w-[72px]' : 'w-[248px]'
        }`}
      >
        <div className="h-full">{renderSidebarContent(sidebarCollapsed)}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="no-print fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/55 backdrop-blur-[2px] tab-panel-enter"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 w-64 max-w-[82vw] h-full shadow-2xl drawer-slide-enter">
            {renderSidebarContent(false)}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="no-print sticky top-0 z-30 h-[64px] shrink-0 border-b border-slate-200/80 bg-white/95 backdrop-blur-xl px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 shadow-[0_2px_14px_rgba(15,23,42,0.025)]">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Abrir menu lateral"
              className="lg:hidden rounded-lg p-2 text-slate-600 hover:bg-slate-100"
            >
              <Menu className="h-5 w-5" />
            </button>

            <button
              type="button"
              onClick={toggleSidebarCollapsed}
              data-testid="desktop-sidebar-toggle"
              aria-label={sidebarCollapsed ? 'Expandir menu lateral' : 'Recolher menu lateral'}
              title={sidebarCollapsed ? 'Expandir menu lateral' : 'Recolher menu lateral'}
              className="hidden lg:inline-flex rounded-lg p-2 text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors"
            >
              {sidebarCollapsed ? (
                <PanelLeftOpen className="h-5 w-5" />
              ) : (
                <PanelLeftClose className="h-5 w-5" />
              )}
            </button>

            <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-sm min-w-0">
              <button
                type="button"
                onClick={() => setRoute({ view: 'portfolio' })}
                className="text-slate-500 hover:text-slate-900 whitespace-nowrap"
              >
                Controladoria
              </button>
              <span className="text-slate-300" aria-hidden="true">/</span>
              {route.view === 'portfolio' && (
                <span className="font-semibold text-slate-900 truncate">
                  Dashboard Geral (Visão Consolidada)
                </span>
              )}
              {route.view === 'reports' && (
                <span className="font-semibold text-slate-900 truncate">
                  Relatórios Gerenciais (Custos, Previsto × Realizado e Recebimentos)
                </span>
              )}
              {route.view === 'ledger' && (
                <span className="font-semibold text-slate-900 truncate">
                  Lançamentos Financeiros
                </span>
              )}

              {route.view === 'movements' && <span className="font-semibold text-slate-900 truncate">Movimentações Financeiras</span>}
              {route.view === 'cost-intelligence' && <span className="font-semibold text-slate-900 truncate">Inteligência de Custos</span>}
              {route.view === 'strategic' && <span className="font-semibold text-slate-900 truncate">{strategicLabels[route.module]}</span>}
              {route.view === 'settings' && (
                <span className="font-semibold text-slate-900 truncate">
                  Configurações do Sistema (Categorias de Custo)
                </span>
              )}
              {route.view === 'obra' && activeObra && (
                <span className="font-semibold text-slate-900 truncate">
                  {activeObra.code} · {activeObra.name}
                </span>
              )}
            </nav>
          </div>

          <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 shrink-0">Ano da obra
            <select aria-label="Ano da obra" value={financialYear} onChange={e=>changeYear(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-2 py-2 text-sm font-semibold">
              {yearOptions}
              <option value="all">Todos os anos</option>
            </select>
          </label>
          {!schemaSetupMessage && route.view !== 'cost-intelligence' && route.view !== 'strategic' && (
            <div className="flex items-center gap-3 shrink-0">
              {route.view === 'obra' && activeObra ? (
                <button
                  type="button"
                  onClick={() => openEntryModal('custo_realizado', activeObra.id)}
                  className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-blue-700 px-4 text-xs font-semibold text-white hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
                >
                  <Plus className="h-4 w-4" />
                  Novo Lançamento
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setEditingObra(null);
                    setObraModalOpen(true);
                  }}
                  className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-blue-700 px-4 text-xs font-semibold text-white hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
                >
                  <Plus className="h-4 w-4" />
                  Nova Obra
                </button>
              )}
            </div>
          )}
        </header>

        <main className="flex-1 min-w-0 px-4 py-5 sm:px-6 sm:py-7 lg:px-8 w-full">
          {budgetWarning && <p role="alert" className="mb-4 text-sm text-amber-800">{budgetWarning}</p>}
          {actionError && (
            <div
              role="alert"
              className="mb-7 flex items-center justify-between rounded-xl border border-rose-200 bg-rose-50 px-5 py-3.5 text-sm text-rose-800 shadow-md"
            >
              <span>{actionError}</span>
              <button
                type="button"
                onClick={() => setActionError('')}
                className="text-xs font-medium underline ml-4"
              >
                Dispensar
              </button>
            </div>
          )}

          {loading ? (
            <div className="space-y-6" aria-busy="true" aria-label="Carregando dados">
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
                {[1, 2, 3, 4].map((i) => (
                  <div
                    key={i}
                    className="h-36 rounded-xl surface-card p-6 animate-pulse"
                  >
                    <div className="h-3 w-28 rounded bg-slate-200" />
                    <div className="mt-4 h-7 w-40 rounded bg-slate-200" />
                    <div className="mt-4 h-2.5 w-36 rounded bg-slate-100" />
                  </div>
                ))}
              </div>
              <div className="h-24 rounded-xl surface-card animate-pulse" />
              <div className="h-80 rounded-xl surface-card animate-pulse" />
            </div>
          ) : schemaSetupMessage ? (
            <div className="view-transition-enter">
              <SupabaseSetupCard
                message={schemaSetupMessage}
                supabaseHost={supabaseHost}
                checking={loading}
                onRetry={loadData}
                onSignOut={signOut}
              />
            </div>
          ) : loadError ? (
            <div className="view-transition-enter rounded-xl surface-card border-rose-200 p-8 text-center">
              <p className="text-base font-semibold text-slate-900">
                Erro ao carregar controladoria
              </p>
              <p className="mt-1.5 text-sm text-slate-600">{loadError}</p>
              <button
                type="button"
                onClick={loadData}
                className="mt-5 rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
              >
                Tentar Novamente
              </button>
            </div>
          ) : (
            <div
              key={financialYear+'-'+(route.view === 'obra' ? `obra-${route.obraId}` : route.view === 'cost-intelligence' ? `cost-intelligence-${activeObra?.id ?? 'empty'}` : route.view === 'strategic' ? `strategic-${route.module}-${activeObra?.id ?? 'empty'}` : route.view)}
              className="view-transition-enter"
            >
              {route.view === 'portfolio' ? (
                <PortfolioDashboard
                  financialData={data}
                  obras={obras}
                  customCategories={mergedCustomCategories}
                  onSelectObra={(obraId) => setRoute({ view: 'obra', obraId })}
                  onNewObra={() => {
                    setEditingObra(null);
                    setObraModalOpen(true);
                  }}
                  onNewEntry={(targetObraId) => openEntryModal('custo_realizado', targetObraId)}
                  onNewPlannedCost={(targetObraId) =>
                    openEntryModal('custo_previsto', targetObraId)
                  }
                  onNewMeasurement={() => openEntryModal('receita')}
                  onToggleEntryStatus={handleToggleEntryStatus}
                  onViewLedger={() => setRoute({ view: 'ledger' })}
                  onViewReports={() => setRoute({ view: 'reports' })}
                  onOpenSettings={() => setRoute({ view: 'settings' })}
                />
              ) : route.view === 'reports' ? (
                <ExpenseReportsView
                  obras={obras}
                  customCategories={mergedCustomCategories}
                  initialObraId={route.obraId}
                  onOpenSettings={() => setRoute({ view: 'settings' })}
                  onSelectObra={(obraId) => setRoute({ view: 'obra', obraId })}
                  onNewPlannedCost={(targetObraId) =>
                    openEntryModal('custo_previsto', targetObraId)
                  }
                  onNewRealizedCost={(targetObraId) =>
                    openEntryModal('custo_realizado', targetObraId)
                  }
                  onNewMeasurement={(targetObraId) =>
                    openEntryModal('receita', targetObraId)
                  }
                />
              ) : route.view === 'ledger' ? (
                <GlobalLedgerView
                  obras={obras}
                  customCategories={mergedCustomCategories}
                  onSelectObra={(obraId) => setRoute({ view: 'obra', obraId })}
                  onViewReports={() => setRoute({ view: 'reports' })}
                />
              ) : route.view === 'movements' ? (
                <div className="space-y-4">
                  <div className="surface-card p-4">
                    <label className="block text-sm font-semibold">Selecione a obra
                      <select className="mt-2 w-full rounded-lg border border-slate-300 p-2 text-sm" value={route.obraId && obras.some(o=>o.id===route.obraId) ? route.obraId : obras[0]?.id ?? ''} onChange={e=>setRoute({view:'movements',obraId:e.target.value})}>
                        {obras.map(o=><option key={o.id} value={o.id}>{o.code} · {o.name}</option>)}
                      </select>
                    </label>
                  </div>
                  {(() => {
                    const selected = obras.find(o => o.id === route.obraId) ?? obras[0];
                    return selected ? <FinancialMovements fiscal={data.fiscalRows} onRemoveManual={async id=>{replaceObraInState(await deleteEntry(selected.id,id));}} key={selected.id} obra={selected} natureFilter={route.nature} onClearNature={()=>setRoute({view:'movements',obraId:selected.id})} customCategories={mergedCustomCategories} onAddEntry={()=>openEntryModal("custo_realizado",selected.id)} onEditEntry={entry=>{setEditingEntry(entry);setEntryDefaults({obraId:selected.id,ccId:entry.costCenterId,type:entry.type});setEntryModalOpen(true);}}/> : <p className="text-slate-600">Nenhuma obra cadastrada.</p>;
                  })()}
                </div>
              ) : route.view === 'settings' ? (
                <SettingsView
                  obras={obras}
                  user={user}
                  savedCustomCategories={savedCustomCategories}
                  mergedCustomCategories={mergedCustomCategories}
                  onAddCustomCategory={handleAddCustomCategory}
                  onRenameCustomCategory={handleRenameCustomCategory}
                  onRemoveCustomCategory={handleRemoveCustomCategory}
                  onBackToPortfolio={() => setRoute({ view: 'portfolio' })}
                />
              ) : (route.view === 'cost-intelligence' || route.view === 'strategic') && !activeObra ? (
                <div className="surface-card p-6 text-sm text-slate-600">Nenhuma obra cadastrada para análise.</div>
              ) : activeObra ? (
                <div className="space-y-4">
                  {(route.view === 'cost-intelligence' || route.view === 'strategic') && <div className="flex items-center justify-between gap-3">
                    <label className="min-w-0 flex-1 text-sm font-semibold text-slate-800"><span className="sr-only">Filtrar por obra</span>
                      <select aria-label="Filtrar por obra" className="block w-full rounded-lg border border-slate-300 bg-white p-2.5 text-sm" value={activeObra.id} onChange={e=>setRoute({...route,obraId:e.target.value})}>
                        {obras.map(o=><option key={o.id} value={o.id}>{o.code} · {o.name}</option>)}
                      </select>
                    </label>
                    <button type="button" className="rounded-lg border border-slate-300 px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50" onClick={()=>setRoute({view:'obra',obraId:activeObra.id})}>Ver obra</button>
                  </div>}
                <ObraDashboard
                  key={activeObra.id}
                  obra={activeObra}
                  strategyWorks={data.financialReady ? annualWorks.map(w=>w.view) : []}
                  costIntelligenceOnly={route.view === 'cost-intelligence'}
                  strategicModule={route.view==='strategic'?route.module:undefined}
                  userScope={userId??'local'}
                  onOpenWork={()=>setRoute({view:'obra',obraId:activeObra.id})}
                  onOpenCostMovement={nature=>setRoute({view:'movements',obraId:activeObra.id,nature})}
                  customCategories={mergedCustomCategories}
                  onBack={() => setRoute({ view: 'portfolio' })}
                  onOpenSettings={() => setRoute({ view: 'settings' })}
                  onEditObra={(obra) => {
                    setEditingObra(obra);
                    setObraModalOpen(true);
                  }}
                  onDeleteObra={(obra) =>
                    setConfirmState({
                      isOpen: true,
                      title: `Excluir "${obra.name}"?`,
                      message:
                        'Todos os centros de custo e lançamentos desta obra serão removidos permanentemente.',
                      confirmLabel: 'Excluir Obra',
                      onConfirm: async () => {
                        await deleteObra(obra.id);
                        setObras((prev) => prev.filter((o) => o.id !== obra.id));
                        setRoute({ view: 'portfolio' });
                        setConfirmState(null);
                      },
                    })
                  }
                  onStatusChange={handleStatusChange}
                  onAddCostCenter={() => {
                    setCcTargetObraId(activeObra.id);
                    setEditingCc(null);
                    setCcModalOpen(true);
                  }}
                  onEditCostCenter={(cc) => {
                    setCcTargetObraId(activeObra.id);
                    setEditingCc(cc);
                    setCcModalOpen(true);
                  }}
                  onDeleteCostCenter={(cc) =>
                    setConfirmState({
                      isOpen: true,
                      title: `Excluir centro de custo "${cc.name}"?`,
                      message:
                        'Os lançamentos vinculados a este centro de custo também serão removidos.',
                      confirmLabel: 'Excluir Centro',
                      onConfirm: async () => {
                        const updated = await deleteCostCenter(activeObra.id, cc.id);
                        replaceObraInState(updated);
                        setConfirmState(null);
                      },
                    })
                  }
                  onAddEntry={(defaultCcId = null, defaultType = 'custo_realizado') =>
                    openEntryModal(defaultType, activeObra.id, defaultCcId)
                  }
                  onEditEntry={(entry) => {
                    setEditingEntry(entry);
                    setEntryDefaults({
                      obraId: activeObra.id,
                      ccId: entry.costCenterId,
                      type: entry.type,
                    });
                    setEntryModalOpen(true);
                  }}
                  onToggleEntryStatus={(entry) =>
                    handleToggleEntryStatus(activeObra.id, entry)
                  }
                  onRemoveManual={async id=>{replaceObraInState(await deleteEntry(activeObra.id,id));}}
                  onDeleteEntry={(entryId, description) =>
                    setConfirmState({
                      isOpen: true,
                      title: 'Excluir lançamento?',
                      message: `Deseja remover "${description}" do extrato desta obra?`,
                      confirmLabel: 'Excluir',
                      onConfirm: async () => {
                        const updated = await deleteEntry(activeObra.id, entryId);
                        replaceObraInState(updated);
                        setConfirmState(null);
                      },
                    })
                  }
                  onViewReport={(obraId) => setRoute({ view: 'reports', obraId })}
                />
                </div>
              ) : (
                <PortfolioDashboard
                  financialData={data}
                  obras={obras}
                  customCategories={mergedCustomCategories}
                  onSelectObra={(obraId) => setRoute({ view: 'obra', obraId })}
                  onNewObra={() => {
                    setEditingObra(null);
                    setObraModalOpen(true);
                  }}
                  onNewEntry={(targetObraId) => openEntryModal('custo_realizado', targetObraId)}
                  onNewPlannedCost={(targetObraId) =>
                    openEntryModal('custo_previsto', targetObraId)
                  }
                  onNewMeasurement={() => openEntryModal('receita')}
                  onToggleEntryStatus={handleToggleEntryStatus}
                  onViewLedger={() => setRoute({ view: 'ledger' })}
                  onViewReports={() => setRoute({ view: 'reports' })}
                  onOpenSettings={() => setRoute({ view: 'settings' })}
                />
              )}
            </div>
          )}
        </main>
      </div>

      {/* Modals */}
      <ObraModal
        isOpen={obraModalOpen}
        initialObra={editingObra}
        nextCodeSuggestion={nextObraCode}
        customCategories={mergedCustomCategories}
        onAddCustomCategory={handleAddCustomCategory}
        onOpenSettings={() => setRoute({ view: 'settings' })}
        onClose={() => setObraModalOpen(false)}
        onSave={handleSaveObra}
      />

      <CostCenterModal
        isOpen={ccModalOpen}
        initialCostCenter={editingCc}
        nextCodeSuggestion={nextCcCode}
        customCategories={mergedCustomCategories}
        onAddCustomCategory={handleAddCustomCategory}
        onOpenSettings={() => setRoute({ view: 'settings' })}
        onClose={() => {
          setCcModalOpen(false);
          setCcTargetObraId(null);
        }}
        onSave={handleSaveCostCenter}
      />

      {(activeObra || obras.length > 0) && (
        <EntryModal
          isOpen={entryModalOpen}
          obras={activeObra ? undefined : obras}
          currentObra={activeObra}
          defaultObraId={entryDefaults.obraId ?? activeObra?.id ?? obras[0]?.id ?? null}
          costCenters={
            activeObra?.costCenters ??
            obras.find((o) => o.id === entryDefaults.obraId)?.costCenters ??
            obras[0]?.costCenters ??
            []
          }
          initialEntry={editingEntry}
          defaultCostCenterId={entryDefaults.ccId}
          defaultType={entryDefaults.type}
          customCategories={mergedCustomCategories}
          onAddCustomCategory={handleAddCustomCategory}
          onOpenSettings={() => setRoute({ view: 'settings' })}
          onClose={() => {
            setEntryModalOpen(false);
            setEditingEntry(null);
          }}
          onSave={handleSaveEntry}
        />
      )}

      {confirmState && (
        <ConfirmModal
          isOpen={confirmState.isOpen}
          title={confirmState.title}
          message={confirmState.message}
          confirmLabel={confirmState.confirmLabel}
          onCancel={() => setConfirmState(null)}
          onConfirm={confirmState.onConfirm}
        />
      )}
    </div></FinancialYearContext.Provider></RegistrationYearContext.Provider></OperationContext.Provider>
  );
}


