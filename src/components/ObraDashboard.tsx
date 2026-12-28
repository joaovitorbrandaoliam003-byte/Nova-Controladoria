import { computeBudgetOverruns, formatOverrunPercent, unbudgetedReportRows, type BudgetOverrunSummary } from '../utils/budgetOverruns';
import {obraFromCash, measurementReceivedAmount, measurementReceivedTotal, type CashRow} from '../utils/cashProjection';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BarChart2,
  CalendarRange,
  CheckCircle2,
  Download,
  Edit3,
  FileText,
  Frown,
  Smile,
  Loader2,
  RefreshCw,
  Minus,
  Plus,
  Search,
  Trash2,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  COST_CATEGORY_GROUPS,
  collectCustomCostCategories,
  type CentroCusto,
  type CentroCustoSummary,
  type Lancamento,
  type LancamentoType,
  type Obra,
  type ObraStatus,
} from '../types/construction';
import {
  buildDateFilteredObra,
  buildReconciledMonthlyObra,
  computeReceivedMonthlyBillingSeries,
  computeCategoryBreakdown,
  computeMonthlyBillingSeries,
  computeObraSummary,
  exportObraToCsv,
  formatCompactCurrency,
  formatCurrency,
  formatDateBR,
  formatPercent,
  formatQuantity,
  formatSignedCurrency,
  isIsoDateInRange,
  normalizeDateRange,
} from '../utils/finance';
import { BudgetControl } from './BudgetControl';
import { CostIntelligence } from './CostIntelligence';
import { financialViewReady, preserveUnchanged, backgroundRefreshDue } from '../utils/financialRefresh';
import { StrategicModules } from './StrategicModules';
import type { StrategicModule } from '../utils/strategicMetrics';
import { FinalProjection } from './FinalProjection';
import { ManagementView } from './ManagementView';
import { FinancialMovements } from './FinancialMovements';
import { ImportedFinancialSummary } from './ImportedFinancialSummary';
import { planningClient } from './ManagementView';
import { ObraTimelineRechartsCard } from './ObraTimelineRechartsCard';
import { CategoryBreakdownChart, MonthlyBillingChart } from './InteractiveCharts';
import { exportObraReportToExcel, createObraReportPdf } from '../utils/pdfReport';

interface ObraDashboardProps {
  obra: Obra;
  costIntelligenceOnly?: boolean;
  strategicModule?: StrategicModule;
  userScope?: string;
  onOpenWork?:()=>void;
  onOpenCostMovement?: (nature: string) => void;
  customCategories?: string[];
  onBack: () => void;
  onEditObra: (obra: Obra) => void;
  onDeleteObra: (obra: Obra) => void;
  onStatusChange: (obraId: string, status: ObraStatus) => Promise<void>;
  onAddCostCenter: () => void;
  onEditCostCenter: (cc: CentroCusto) => void;
  onDeleteCostCenter: (cc: CentroCusto) => void;
  onAddEntry: (defaultCcId?: string | null, defaultType?: LancamentoType) => void;
  onEditEntry: (entry: Lancamento) => void;
  onToggleEntryStatus?: (entry: Lancamento) => Promise<void>;
  onRemoveManual?: (id:string)=>Promise<void>;
  onDeleteEntry: (entryId: string, description: string) => void;
  onViewReport: (obraId: string) => void;
  onOpenSettings?: () => void;
}


export function ObraDashboard({
  obra,
  costIntelligenceOnly = false,
  strategicModule, userScope, onOpenWork,
  onOpenCostMovement,
  customCategories: savedCustomCategories = [],
  onBack,
  onEditObra,
  onDeleteObra,
  onStatusChange,
  onAddCostCenter,
  onEditCostCenter,
  onDeleteCostCenter,
  onAddEntry,
  onEditEntry,
  onToggleEntryStatus,
  onDeleteEntry,onRemoveManual,
  onViewReport,
  onOpenSettings,
}: ObraDashboardProps) {
  const [importedLoading,setImportedLoading]=useState(true);
  const [confirmedImportedObraId,setConfirmedImportedObraId]=useState<string|null>(null);
  const [lastImportedAt,setLastImportedAt]=useState('');
  const [importedRows,setImportedRows] = useState<CashRow[]>([]);
  const [poolFiscalNet,setPoolFiscalNet] = useState<Record<string,number>|null>(null);
  const [poolFiscalRetention,setPoolFiscalRetention] = useState<Record<string,number>|null>(null);
  const [poolFiscalDates,setPoolFiscalDates] = useState<Record<string,{emissao:string;vencimento:string;baixa_planilha:string|null}>|null>(null);
  const [importedError,setImportedError] = useState('');
  const [importedVersion,setImportedVersion] = useState(0);
  const importInFlight=useRef(false);
  const lastImportStarted=useRef(0);
  const refreshImported=useCallback(()=>{
    if(!importInFlight.current) setImportedVersion(v=>v+1);
  },[]);
  useEffect(()=>{
    let active=true;
    importInFlight.current=true;
    lastImportStarted.current=Date.now();
    setImportedLoading(true);
    (async()=>{
      const db=await planningClient();
      const all:CashRow[]=[];
      for(let start=0;active;start+=500){
        const r=await db.from('obra_movimentacoes_financeiras').select('*').eq('obra_id',obra.id).order('data_baixa').order('id').range(start,start+499);
        if(r.error)throw r.error;
        all.push(...r.data);
        if(r.data.length<500)break;
      }
      if(!active)return;
      if(!all.length&&obra.id==='obra-17b2805f')throw new Error('Nenhuma movimentação encontrada para esta obra.');
      if(obra.id==='obra-659445b8'){
        const fiscal=await db.from('obra_medicoes_fiscais').select('nf,valor_liquido,retencao_total,emissao,vencimento,baixa_planilha').eq('obra_id',obra.id);
        if(!active)return;
        setPoolFiscalNet(fiscal.error||!fiscal.data?.length?null:Object.fromEntries(fiscal.data.map(r=>[String(r.nf),Number(r.valor_liquido)])));
        setPoolFiscalRetention(fiscal.error||!fiscal.data?.length?null:Object.fromEntries(fiscal.data.map(r=>[String(r.nf),Number(r.retencao_total)])));
        setPoolFiscalDates(fiscal.error||!fiscal.data?.length?null:Object.fromEntries(fiscal.data.map(r=>[String(r.nf),{emissao:r.emissao,vencimento:r.vencimento,baixa_planilha:r.baixa_planilha}])));
      } else {setPoolFiscalNet(null);setPoolFiscalRetention(null);setPoolFiscalDates(null);}
      setImportedRows(previous=>preserveUnchanged(previous,all));
      setConfirmedImportedObraId(obra.id);
      setImportedError('');
      setLastImportedAt(new Date().toLocaleTimeString('pt-BR',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit'}));
    })().catch(e=>{if(active)setImportedError(e.message||String(e));}).finally(()=>{
      if(active){importInFlight.current=false;setImportedLoading(false);}
    });
    return()=>{active=false;importInFlight.current=false;};
  },[obra.id,importedVersion]);
  // Refresh in the background, never on native select/window focus, and do not unmount
  // any view that already has a confirmed snapshot for this obra.
  useEffect(()=>{
    const sync=()=>{
      if(backgroundRefreshDue(document.visibilityState==='visible',importInFlight.current,lastImportStarted.current,Date.now(),60000)) refreshImported();
    };
    const timer=window.setInterval(sync,60000);
    document.addEventListener('visibilitychange',sync);
    return()=>{window.clearInterval(timer);document.removeEventListener('visibilitychange',sync);};
  },[refreshImported]);
  const [dreMode,setDreMode]=useState('manager');
  const [financialNature,setFinancialNature]=useState<string>();
  const [measurementFilter, setMeasurementFilter] = useState<'all' | 'paid' | 'open'>('all');
  const [editingReceipt, setEditingReceipt] = useState<CashRow | null>(null);
  const [measurementAmount, setMeasurementAmount] = useState('');
  const [receiptAmount, setReceiptAmount] = useState('');
  const [receiptError, setReceiptError] = useState('');
  const [savingReceipt, setSavingReceipt] = useState(false);

  async function saveReceipt(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingReceipt || savingReceipt) return;
    const value = receiptAmount.trim().replace(',', '.');
    if (!/^\d{1,13}(\.\d{1,2})?$/.test(value) || Number(value) <= 0) {
      setReceiptError('Informe um valor positivo em reais, com até duas casas decimais.');
      return;
    }
    const measured = measurementAmount.trim().replace(',', '.');
    if (measured && (!/^\d{1,13}(\.\d{1,2})?$/.test(measured) || Number(measured) <= 0)) {
      setReceiptError('Informe um valor da medição positivo, com até duas casas decimais.');
      return;
    }
    setSavingReceipt(true);
    setReceiptError('');
    try {
      const db = await planningClient();
      const result = await db.from('obra_movimentacoes_financeiras')
        .update({credito: Number(value), valor_medicao: measured ? Number(measured) : null})
        .eq('obra_id', obra.id).eq('id', editingReceipt.id).eq('credito', editingReceipt.credito)
        .filter('valor_medicao', editingReceipt.valor_medicao == null ? 'is' : 'eq', editingReceipt.valor_medicao ?? null)
        .select('*').maybeSingle();
      if (result.error) throw result.error;
      if (!result.data) throw new Error('O recebimento foi alterado ou a edição não está disponível. Atualize a página e confira o valor.');
      setImportedRows(rows => rows.map(row => row.id === editingReceipt.id ? result.data as CashRow : row));
      setEditingReceipt(null);
      setImportedVersion(v=>v+1);
    } catch (error) {
      setReceiptError((error as {message?: string})?.message || 'Não foi possível salvar o recebimento.');
    } finally {
      setSavingReceipt(false);
    }
  }

  const [financialFile, setFinancialFile] = useState<File | null>(null);
  const [obraTab, setObraTab] = useState<'summary' | 'schedule' | 'ledger' | 'measurements' | 'dre' | 'cash' | 'forecast' | 'abc' | 'alerts' | 'cost-intelligence'>('summary');
  const [ccFilter, setCcFilter] = useState<string>('todos');
  const [categoryFilter, setCategoryFilter] = useState<string>('todas');
  const [entrySearch, setEntrySearch] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [exporting, setExporting] = useState<'pdf' | 'excel' | null>(null);
  const [pdfError, setPdfError] = useState('');
  const [pdfPreview, setPdfPreview] = useState<Awaited<ReturnType<typeof createObraReportPdf>> | null>(null);
  const [pdfUrl, setPdfUrl] = useState('');
  const pdfDialog = useRef<HTMLDialogElement>(null);
  const pdfPages = useRef<HTMLDivElement>(null);
  const [previewStatus, setPreviewStatus] = useState<'loading' | 'ready' | 'error'>('loading');

  useEffect(() => {
    const container = pdfPages.current;
    if (!pdfPreview || !container) return;
    let active = true;
    let destroy: (() => Promise<void>) | undefined;
    setPreviewStatus('loading');
    const renderPages = async () => {
      const [pdf, worker, data] = await Promise.all([
        import('pdfjs-dist'),
        import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
        pdfPreview.blob.arrayBuffer(),
      ]);
      if (!active) return;
      pdf.GlobalWorkerOptions.workerSrc = worker.default;
      const task = pdf.getDocument({ data });
      destroy = () => task.destroy();
      const document = await task.promise;
      for (let index = 1; index <= document.numPages; index++) {
        const page = await document.getPage(index);
        if (!active) return;
        const viewport = page.getViewport({ scale: 1.8 });
        const canvas = container.ownerDocument.createElement('canvas');
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        canvas.className = 'mx-auto block h-auto w-full max-w-4xl bg-white shadow-sm';
        canvas.setAttribute('role', 'img');
        canvas.setAttribute('aria-label', `Página ${index} do relatório`);
        await page.render({ canvas, viewport }).promise;
        if (!active) return;
        container.appendChild(canvas);
      }
      setPreviewStatus('ready');
    };
    void renderPages().catch(() => { if (active) setPreviewStatus('error'); });
    return () => {
      active = false;
      container.replaceChildren();
      void destroy?.().catch(() => {});
    };
  }, [pdfPreview]);

  useEffect(() => {
    const dialog = pdfDialog.current;
    if (!pdfPreview || !dialog) return;
    const url = URL.createObjectURL(pdfPreview.blob);
    setPdfUrl(url);
    dialog.showModal();
    return () => {
      dialog.close();
      URL.revokeObjectURL(url);
    };
  }, [pdfPreview]);

  useEffect(() => {
    setCcFilter('todos');
    setCategoryFilter('todas');
    setDateFrom('');
    setDateTo('');
  }, [obra.id]);

  const summary = useMemo(() => computeObraSummary(obra), [obra]);

  const dateRange = useMemo(
    () => normalizeDateRange(dateFrom, dateTo),
    [dateFrom, dateTo]
  );

  const chartObra = useMemo(
    () => buildDateFilteredObra(obra, dateFrom, dateTo),
    [obra, dateFrom, dateTo]
  );

  const chartSummary = useMemo(
    () => (dateRange.isActive ? computeObraSummary(chartObra) : summary),
    [dateRange.isActive, chartObra, summary]
  );

  const settledEntries = useMemo(
    () => importedRows.length ? obraFromCash(obra, importedRows).lancamentos : null,
    [obra, importedRows]
  );
  const importedMeasurements = new Map(importedRows.map(row => ['imported-cash:' + row.id + ':credito', row.valor_medicao]));
  const measurements = useMemo(() => {
        const manual = obra.lancamentos.filter(entry => entry.type === 'receita');
        const settledIds = new Set(settledEntries?.map(entry => entry.id) ?? []);
        const poolMeasuredIds = new Set(importedRows.filter(row => row.valor_medicao != null && Number(row.valor_medicao) > 0).map(row => 'imported-cash:' + row.id + ':credito'));
        const imported = (settledEntries ?? []).filter(entry => entry.type === 'receita' && entry.id.startsWith('imported-cash:') && (obra.id !== 'obra-659445b8' || poolMeasuredIds.has(entry.id)));
        return [
          ...manual.filter(entry => !settledEntries || (entry.status !== 'Pago' && !entry.receivedAmount) || settledIds.has(entry.id)),
          ...imported,
        ].sort((first, second) => first.date.localeCompare(second.date));
  }, [obra.id, obra.lancamentos, settledEntries, importedRows]);
  const measuredAmount = (entry: Lancamento) => entry.id.startsWith('imported-cash:')
    ? Number(importedMeasurements.get(entry.id) ?? 0)
    : entry.amount;
  const measurementTotal = (entries: Lancamento[]) => entries.reduce((sum, entry) => sum + Math.round(measuredAmount(entry) * 100), 0) / 100;
  const totalMeasured = measurementTotal(measurements);
  const variableContract = obra.contractMode === 'variable';
  const paidMeasurements = measurements.filter(entry => entry.status === 'Pago');
  const percentMeasured = obra.contractValue > 0 ? totalMeasured / obra.contractValue * 100 : 0;

  const paidByCategory = useMemo(() => {
    const paidEntries = settledEntries ?? obraFromCash(obra, []).lancamentos;
    const centsByCategory = new Map<string, number>();
    for (const entry of paidEntries) {
      if (entry.type !== 'custo_realizado' || entry.status !== 'Pago') continue;
      const category = entry.costCategory?.trim()
        || obra.costCenters.find(center => center.id === entry.costCenterId)?.category?.trim()
        || 'Geral';
      const cents = Math.round(entry.amount * 100);
      centsByCategory.set(category, (centsByCategory.get(category) ?? 0) + cents);
    }
    return centsByCategory;
  }, [settledEntries, obra]);

  const isAngloGold = obra.id === 'obra-17b2805f';
  // Reporting projection only. No artificial payment or manual ledger entry.
  const [fpg,setFpg]=useState<{obraId:string;cutoff:string;entries:Lancamento[];failed?:boolean}>();
  const [fpgLoading,setFpgLoading]=useState(false);
  const [fpgRefreshError,setFpgRefreshError]=useState('');
  const fpgCutoff=dateRange.to??'';
  const editingLedger=obraTab==='ledger';
  useEffect(()=>{
    let active=true;
    if(!isAngloGold || editingLedger){setFpgLoading(false);return;}
    setFpgLoading(true);
    setFpg(prev => prev?.obraId === obra.id && prev.cutoff===fpgCutoff ? prev : undefined);
    (async()=>{
      const db=await planningClient();
      const {data,error}=await db.from('obra_provisoes_conciliadas')
        .select('data_ferias,data_decimo,pago_ferias,pago_decimo,baixa,vinc_ferias,vinc_decimo,documento,origem,liquido,mes,competencia,funcionario,natureza,ferias,decimo,item_ferias,item_decimo')
        .eq('obra_id',obra.id).gte('competencia','2025-09-01').lte('competencia','2026-09-30')
        .order('competencia').order('funcionario');
      if(error||!data||new Set(data.map(row=>row.competencia)).size!==13) throw new Error('FPG incompleta');
      const entries:Lancamento[]=[];
      data.forEach((row,i)=>{
        for(const kind of ['ferias','decimo'] as const){
          const linked = row.baixa && (!dateRange.to || row.baixa <= dateRange.to) ? Number(kind==='ferias'?row.vinc_ferias:row.vinc_decimo) : 0;
          const dataPagamento=kind==='ferias'?row.data_ferias:row.data_decimo;
          const pago=dataPagamento&&(!dateRange.to||dataPagamento<=dateRange.to)?Number(kind==='ferias'?row.pago_ferias:row.pago_decimo):0;
          const cents=Math.max(0,Math.round(Number(row[kind]??0)*100)-Math.round(linked*100)-Math.round(pago*100));
          if(!cents)continue;
          const category=(kind==='ferias'?row.item_ferias:row.item_decimo)||row.natureza;
          entries.push({id:'provision-fpg:'+i+':'+kind,costCenterId:null,costCategory:category,
            type:'custo_realizado',date:row.competencia,amount:cents/100,status:'Pendente',
            supplierOrClient:row.funcionario,documentNumber:'FPG '+row.competencia.slice(2,7).replace('-','.'),
            description:kind==='ferias'?'Provisão de férias':'Provisão de 13º'});
        }
      });
      
      if(active){setFpg(prev=>preserveUnchanged(prev,{obraId:obra.id,cutoff:fpgCutoff,entries}));setFpgRefreshError('');}
    })().catch(()=>{
      if(active){
        setFpgRefreshError('Não foi possível atualizar as provisões.');
        setFpg(prev=>prev?.obraId===obra.id&&prev.cutoff===fpgCutoff&&!prev.failed?prev:{obraId:obra.id,cutoff:fpgCutoff,entries:[],failed:true});
      }
    }).finally(()=>{if(active)setFpgLoading(false);});
    return ()=>{active=false};
  },[obra.id,isAngloGold,importedVersion,editingLedger,dateRange.to,fpgCutoff]);
  // A fully settled payroll has no remaining provisions but still yields a valid report.
  const resultsReady = isAngloGold && fpg?.obraId === obra.id && fpg.cutoff===fpgCutoff && !fpg.failed && settledEntries !== null;
  const provisions = resultsReady ? fpg.entries : [];
  const provisionItems=new Map<string,number>();
  const managerialBudget=paidByCategory && new Map(paidByCategory);
  let vacation=0,bonus=0;
  for(const e of provisions){
    const item=e.costCategory||'Geral',cents=Math.round(e.amount*100);
    provisionItems.set(item,(provisionItems.get(item)||0)+cents);
    managerialBudget?.set(item,(managerialBudget.get(item)||0)+cents);
    if(e.id.endsWith(':ferias'))vacation+=cents;else bonus+=cents;
  }
  const provisionCost=(vacation+bonus)/100;
  const awaitingResults=isAngloGold && !resultsReady;
  const managerial=dreMode==='manager' && resultsReady;
  const dreCash=dreMode!=='competencia'&&!managerial;
  const [payroll, setPayroll] = useState<{
    obraId: string;
    totals?: Record<string, number>;
    error?: string;
  }>();

  useEffect(() => {
    if (!isAngloGold) return;
    let active = true;
    async function loadPayroll() {
      const db = await planningClient();
      const totals: Record<string, number> = {};
      for (let start = 0; ; start += 500) {
        const { data, error } = await db.from('obra_folha_liquida')
          .select('natureza,valor').eq('obra_id', obra.id)
          .order('competencia').order('funcionario').range(start, start + 499);
        if (error) throw error;
        for (const row of data) {
          totals[row.natureza] = (totals[row.natureza] ?? 0) + Math.round(Number(row.valor) * 100);
        }
        if (data.length < 500) break;
      }
      if (active) setPayroll(previous=>preserveUnchanged(previous,{obraId:obra.id,totals}));
    }
    loadPayroll().catch(() => {
      if (active) setPayroll(previous=>previous?.obraId===obra.id&&previous.totals?previous:{ obraId: obra.id, error: 'Não foi possível consultar a folha líquida.' });
    });
    return () => { active = false; };
  }, [isAngloGold, obra.id, importedVersion]);

  const payrollBreakdown = ['Mão de Obra Direta', 'Mão de Obra Indireta'].map(nature => {
    const total = payroll?.totals?.[nature] ?? 0;
    const reconciledIds = new Set(importedRows.filter(row =>
      /^(Salário líquido|Rescisão líquida) — FPG \d{2}\.\d{2} — conciliado com folha$/.test(row.descricao_controladoria ?? '')
    ).map(row => 'imported-cash:' + row.id + ':debito'));
    const otherEntries = (settledEntries ?? []).filter(e => e.type === 'custo_realizado'
      && e.costCategory?.trim() === nature && !reconciledIds.has(e.id)
      && !e.description?.startsWith('Baixa gerencial pela planilha — FPG '))
      .sort((a,b) => a.date.localeCompare(b.date));
    const other = otherEntries.reduce((sum,e) => sum + Math.round(e.amount * 100),0);
    const pending = obra.lancamentos.reduce((sum, entry) => {
      const isPendingPayroll = entry.type === 'custo_realizado' && entry.status === 'Pendente'
        && entry.costCategory === nature && /^FPG \d{2}\.\d{2}$/.test(entry.documentNumber ?? '');
      return isPendingPayroll ? sum + Math.round(entry.amount * 100) : sum;
    }, 0);
    return { nature, total, pending, other, otherEntries };
  });

  const transportBreakdown = useMemo(() => {
    if (obra.code.trim() !== 'PR 2024 273' || !settledEntries) return undefined;
    let gross = 0;
    let reversals = 0;
    for (const entry of settledEntries) {
      if (entry.type !== 'custo_realizado' || entry.costCategory !== 'Fretes, Transportes e Mobilização') continue;
      const cents = Math.round(entry.amount * 100);
      if (cents > 0) gross += cents;
      else reversals += cents;
    }
    return reversals ? { gross: gross / 100, reversals: reversals / 100 } : undefined;
  }, [obra.code, settledEntries]);

  const cashflowBreakdown = useMemo(() => {
    let receitaRecebida = 0;
    let receitaAReceber = 0;
    let totalPago = 0;
    let totalPendente = 0;
    const docKey = (doc:string) => String(doc??'').replace(/^NF[.\s:-]*/i,'').trim();
    const poolNetReady = obra.id==='obra-659445b8' && poolFiscalNet!==null && obra.lancamentos.filter(l=>l.type==='receita' && l.status!=='Pago').every(l=>poolFiscalNet[docKey(l.documentNumber)]!==undefined);
    for (const l of obra.lancamentos) {
      if (l.type === 'receita') {
        const recebido = l.receivedAmount ?? (l.status === 'Pago' ? l.amount : 0);
        receitaRecebida += recebido;
        if (obra.id!=='obra-659445b8' || l.status!=='Pago') {
          receitaAReceber += Math.max(0, (poolNetReady ? poolFiscalNet![docKey(l.documentNumber)] : l.amount) - recebido);
        }
      } else if (l.type === 'custo_realizado') {
        if (l.status === 'Pago') totalPago += l.amount;
        else totalPendente += l.amount;
      }
    }
    if (settledEntries) {
      receitaRecebida = settledEntries.filter(l => l.type === 'receita').reduce((sum, l) => sum + Math.round(l.amount * 100), 0) / 100;
      totalPago = settledEntries.filter(l => l.type === 'custo_realizado').reduce((sum, l) => sum + Math.round(l.amount * 100), 0) / 100;
    }
    return {
      receitaRecebida: Math.round(receitaRecebida * 100) / 100,
      receitaAReceber: Math.round(receitaAReceber * 100) / 100,
      receitaAReceberLiquida: poolNetReady,
      totalPago: Math.round(totalPago * 100) / 100,
      totalPendente: Math.round(totalPendente * 100) / 100,
    };
  }, [obra, settledEntries, poolFiscalNet]);

  const customCategories = useMemo(() => {
    const merged = new Set([
      ...savedCustomCategories,
      ...collectCustomCostCategories([obra]),
    ]);
    return Array.from(merged).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [obra, savedCustomCategories]);

  // Dashboard charts and PDF share the exact same reconciled monthly projection.
  const reconciledChartObra = useMemo(() => settledEntries
    ? buildReconciledMonthlyObra(obra, settledEntries, provisions, dateFrom, dateTo)
    : chartObra, [settledEntries, provisions, obra, chartObra, dateFrom, dateTo]);

  const categoryBreakdown = useMemo(
    () => computeCategoryBreakdown([reconciledChartObra], customCategories),
    [reconciledChartObra, customCategories]
  );

  const billingSeries = useMemo(() => {
    if (!settledEntries) return isAngloGold ? [] : computeMonthlyBillingSeries([chartObra]);
    return computeReceivedMonthlyBillingSeries(reconciledChartObra);
  }, [settledEntries, reconciledChartObra, chartObra, isAngloGold]);

  const ccMap = useMemo(
    () => new Map(obra.costCenters.map((cc) => [cc.id, cc])),
    [obra.costCenters]
  );

  const matchingEntries = useMemo(() => {
    const q = entrySearch.trim().toLowerCase();
    return (settledEntries ?? obra.lancamentos).filter((l) => {
      if (l.type !== 'custo_previsto' && (l.type !== 'custo_realizado' || l.status !== 'Pago')) return false;
      if (l.type === 'custo_realizado' && !isIsoDateInRange(l.date, dateFrom, dateTo)) return false;
      if (ccFilter !== 'todos') {
        if (ccFilter === 'receita') return false;
        if (ccFilter !== 'receita' && l.costCenterId !== ccFilter) return false;
      }
      if (categoryFilter !== 'todas') {
        if (categoryFilter === 'receita') return false;
        if (categoryFilter !== 'receita') {
          const cat =
            l.costCategory ||
            (l.costCenterId ? ccMap.get(l.costCenterId)?.category : undefined);
          if (cat !== categoryFilter) return false;
        }
      }
      if (!q || l.type === 'custo_realizado') return true;
      return (
        l.description.toLowerCase().includes(q) ||
        l.supplierOrClient.toLowerCase().includes(q) ||
        l.documentNumber.toLowerCase().includes(q) ||
        (l.unit ? l.unit.toLowerCase().includes(q) : false)
      );
    });
  }, [settledEntries, obra.lancamentos, dateFrom, dateTo, ccFilter, categoryFilter, entrySearch, ccMap]);

  const { filteredEntries, gastoPorPrevisto } = useMemo(() => {
    const natureKey = (entry: Lancamento) => {
      const nature = entry.costCategory || (entry.costCenterId ? ccMap.get(entry.costCenterId)?.category : '');
      return nature ? JSON.stringify([entry.costCenterId, nature.trim()]) : '';
    };
    const plannedByNature = new Map<string, string>();
    const gastoPorPrevisto = new Map<string, number>();
    for (const entry of matchingEntries) {
      if (entry.type !== 'custo_previsto') continue;
      const key = natureKey(entry);
      if (key && !plannedByNature.has(key)) plannedByNature.set(key, entry.id);
    }
    for (const entry of matchingEntries) {
      if (entry.type !== 'custo_realizado') continue;
      const plannedId = plannedByNature.get(natureKey(entry));
      if (!plannedId) continue;
      gastoPorPrevisto.set(plannedId, (gastoPorPrevisto.get(plannedId) ?? 0) + Math.round(entry.amount * 100));
    }
    const filteredEntries = matchingEntries.filter(entry => entry.type === 'custo_previsto');
    return { filteredEntries, gastoPorPrevisto };
  }, [matchingEntries, ccMap]);

  // Reuse the existing report-only grouping; no synthetic budget or payment is saved.
  const unbudgetedRows = useMemo(() => isAngloGold ? unbudgetedReportRows(
    matchingEntries, obra.lancamentos, ccMap, undefined, entrySearch,
  ) : [], [isAngloGold, matchingEntries, obra.lancamentos, ccMap, entrySearch]);
  const visibleBudgetRowCount = filteredEntries.length + unbudgetedRows.length;
  const unbudgetedSpentCents = unbudgetedRows.reduce((sum, row) => sum + row.spentCents, 0);
  const budgetFilterCategories = useMemo(() => {
    const known = new Set<string>(COST_CATEGORY_GROUPS.flatMap(group => [...group.items]));
    return Array.from(new Set([
      ...customCategories,
      ...Array.from(paidByCategory.keys()).filter(nature => !known.has(nature)),
    ])).sort((a,b) => a.localeCompare(b,'pt-BR'));
  }, [customCategories, paidByCategory]);

  const filteredEntriesTotals = useMemo(() => {
    let realizado = 0;
    let previsto = 0;
    for (const l of filteredEntries) {
      previsto += l.amount;
      realizado += (gastoPorPrevisto.get(l.id) ?? 0) / 100;
    }
    return {
      realizado: Math.round(realizado * 100) / 100,
      previsto: Math.round(previsto * 100) / 100,
    };
  }, [filteredEntries, gastoPorPrevisto]);



  const budgetOverruns = useMemo(() => computeBudgetOverruns([...filteredEntries.map(entry => ({
    id: entry.id,
    description: entry.description,
    nature: entry.costCategory || (entry.costCenterId ? ccMap.get(entry.costCenterId)?.category : '') || '',
    plannedCents: Math.round(entry.amount * 100),
    spentCents: gastoPorPrevisto.get(entry.id) ?? 0,
  })), ...unbudgetedRows]), [filteredEntries, gastoPorPrevisto, ccMap, unbudgetedRows]);

  const budgetOverrunById = useMemo(() => new Map(budgetOverruns.rows.map(row => [row.id, row])), [budgetOverruns]);

  // Keep the single-center display aligned with the full reconciled dashboard.
  // Unassigned reporting provisions belong to its sole cost center only.
  const centerSummary = useMemo(() => {
    if (!settledEntries) return summary;
    const soleCenterId = obra.costCenters.length === 1 ? obra.costCenters[0].id : undefined;
    const entries = [...settledEntries, ...provisions].map(entry =>
      soleCenterId && entry.type === 'custo_realizado' && !entry.costCenterId
        ? { ...entry, costCenterId: soleCenterId } : entry);
    return computeObraSummary({ ...obra, lancamentos: entries });
  }, [settledEntries, provisions, obra, summary]);

  const maxCcValue = useMemo(() => {
    let m = 10000;
    for (const cc of centerSummary.centrosCusto) {
      m = Math.max(m, cc.previsto, cc.realizado);
    }
    return m * 1.1;
  }, [centerSummary.centrosCusto]);

  const handleExportCsv = () => {
    const csv = exportObraToCsv(obra);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${obra.code.toLowerCase()}-controladoria.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleExportReport = async (format: 'pdf' | 'excel') => {
    if (exporting) return;
    setPdfError('');
    setExporting(format);
    try {
      const options = { obra, dateFrom, dateTo, customCategories, expectedImportedCount: importedRows.length };
      if (format === 'pdf') {
        // The PDF uses the same visible rows, subtotals and excesses as the dashboard.
        setPdfPreview(await createObraReportPdf({
        ...options,
        visibleMonthly: settledEntries && !awaitingResults ? billingSeries : undefined,
        visibleBudget: {
          overruns: budgetOverruns,
          layout: 'dashboard',
          rows: [...filteredEntries.map(entry => {
            const cc = entry.costCenterId ? ccMap.get(entry.costCenterId) : null;
            const unitPrice = entry.unitPrice !== undefined ? entry.unitPrice
              : entry.quantity && entry.quantity > 0 ? entry.amount / entry.quantity : undefined;
            const quantity = entry.quantity !== undefined
              ? [formatQuantity(entry.quantity) + ' ' + (entry.unit || 'un'),
                unitPrice !== undefined ? formatCurrency(unitPrice) + '/' + (entry.unit || 'un') : ''].filter(Boolean).join('\n')
              : entry.unit || '—';
            const cents = gastoPorPrevisto.get(entry.id) ?? 0;
            const overrun = budgetOverrunById.get(entry.id);
            return [
              formatDateBR(entry.date),
              'Valor Previsto',
              cc ? [cc.code, cc.name, entry.costCategory || cc.category].filter(Boolean).join('\n') : 'Receita\nFaturamento',
              [entry.description, [entry.supplierOrClient, entry.documentNumber].filter(Boolean).join(' · ')].filter(Boolean).join('\n'),
              quantity,
              formatCurrency(entry.amount),
              gastoPorPrevisto.has(entry.id) ? formatCurrency(cents / 100) : '—',
              overrun ? formatCurrency(overrun.excessCents / 100) : '—',
              overrun && overrun.excessPercent !== null ? formatOverrunPercent(overrun.excessPercent) : '—',
              getBudgetEntryStatus(entry.amount, cents).label,
            ];
          }), ...unbudgetedRows.map(row => {
            const cc = row.centerId ? ccMap.get(row.centerId) : null;
            return [
              '—', 'Valor Gasto',
              cc ? [cc.code, cc.name, row.nature].filter(Boolean).join('\n') : 'Sem centro de custo\n' + row.nature,
              row.description + '\n' + row.count + ' lançamento(s) · Sem item previsto',
              '—', '—', formatCurrency(row.spentCents / 100),
              row.spentCents > 0 ? formatCurrency(row.spentCents / 100) : '—', '—',
              getBudgetEntryStatus(0, row.spentCents).label,
            ];
          })],
          subtotal: [
            'Subtotal (' + visibleBudgetRowCount + (visibleBudgetRowCount === 1 ? ' registro)' : ' registros)'),
            '', '', '', '',
            formatCurrency(filteredEntriesTotals.previsto),
            formatCurrency((Math.round(filteredEntriesTotals.realizado * 100) + unbudgetedSpentCents) / 100),
            formatCurrency(budgetOverruns.excessCents / 100),
            '—', '',
          ],
        },
      }));
      } else await exportObraReportToExcel(options);
    } catch (error) {
      setPdfError(error instanceof Error ? error.message : 'Não foi possível gerar o relatório da obra.');
    } finally {
      setExporting(null);
    }
  };

  const hasImportedCash = importedRows.length > 0;
  const displayedSpend = hasImportedCash ? cashflowBreakdown.totalPago + provisionCost : summary.totalRealizado;
  const displayedBudgetBalance = summary.totalPrevisto - displayedSpend;
  const displayedExecution = summary.totalPrevisto > 0 ? displayedSpend / summary.totalPrevisto * 100 : displayedSpend > 0 ? 100 : 0;
  const usePaidMeasurements = isAngloGold;

  const displayedRevenue = cashflowBreakdown.receitaRecebida;
  const displayedResult = hasImportedCash
    ? (Math.round(displayedRevenue * 100) - Math.round(displayedSpend * 100)) / 100
    : summary.resultadoRealizado;

  const displayedMargin = hasImportedCash
    ? (displayedRevenue > 0 ? displayedResult / displayedRevenue * 100 : null)
    : variableContract && summary.receitaMedida <= 0 ? null : summary.margemRealizadaPercent;
  const isProfit = hasImportedCash ? displayedResult > 0.005 : summary.statusResultado === 'lucro';
  const isLoss = hasImportedCash ? displayedResult < -0.005 : summary.statusResultado === 'prejuizo';

  const strategicEntries=useMemo(()=>[...(settledEntries??obraFromCash(obra,[]).lancamentos),...(resultsReady?fpg?.entries??[]:[])],[obra,settledEntries,resultsReady,fpg]);
  const strategicCashEntries=useMemo(()=>obraFromCash(obra,importedRows,true).lancamentos,[obra,importedRows]);
  const strategicReady=financialViewReady(confirmedImportedObraId,obra.id,!awaitingResults);
  const refreshing=importedLoading||(isAngloGold&&!editingLedger&&fpgLoading);
  const refreshStatus=<div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-4 py-3">
    <p className="text-sm text-slate-600" aria-live="polite">{refreshing?'Atualizando dados em segundo plano…':lastImportedAt?'Movimentações consultadas às '+lastImportedAt:'Atualização de dados da obra'}</p>
    <button type="button" disabled={refreshing} onClick={refreshImported} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"><RefreshCw className={'h-4 w-4 '+(refreshing?'animate-spin':'')}/> Atualizar dados</button>
  </div>;
  const refreshWarning=(importedError||fpgRefreshError)&&strategicReady?<p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800" role="status">Não foi possível concluir a última atualização. Os últimos dados confirmados continuam disponíveis; confira a atualização antes de usar os totais em decisões.</p>:null;
  const initialAnalysisStatus=<div className="surface-card p-5 text-sm text-slate-700" role="status">
    {fpg?.failed||importedError?<><p>Não foi possível confirmar os dados da obra. Tente atualizar antes da análise.</p><button type="button" disabled={refreshing} className="mt-2 font-semibold text-blue-700 underline disabled:opacity-50" onClick={refreshImported}>Tentar novamente</button></>:<p>Conciliando a base financeira da obra…</p>}
  </div>;
  const renderCostIntelligence=()=>strategicReady?<div className="space-y-4">{refreshStatus}{refreshWarning}<CostIntelligence key={obra.id} obra={obra} entries={strategicEntries} imported={importedRows} onViewCategory={nature=>{if(costIntelligenceOnly&&onOpenCostMovement)onOpenCostMovement(nature);else{setFinancialNature(nature);setObraTab('ledger');}}}/></div>:initialAnalysisStatus;
  if(strategicModule){
    if(!strategicReady)return initialAnalysisStatus;
    return <div className="space-y-4">{refreshStatus}{refreshWarning}<StrategicModules key={strategicModule+':'+obra.id} module={strategicModule} obra={obra} entries={strategicEntries} cashEntries={strategicCashEntries} imported={importedRows} userScope={userScope??'local'} totals={{budget:summary.totalPrevisto,spend:displayedSpend,revenue:displayedRevenue,result:displayedResult,measured:totalMeasured}} onViewCategory={nature=>onOpenCostMovement?.(nature)} onViewWork={onOpenWork??onBack} onViewReport={()=>onViewReport(obra.id)}/></div>;
  }
  if(costIntelligenceOnly)return renderCostIntelligence();

  return (
    <div className="space-y-8">
      <dialog ref={pdfDialog} aria-labelledby="obra-pdf-title"
        onCancel={event => { event.preventDefault(); setPdfPreview(null); }}
        className="m-auto w-[min(96vw,72rem)] max-w-none rounded-xl border border-slate-200 bg-white p-0 shadow-xl backdrop:bg-slate-950/50">
        {pdfPreview && <>
          <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
            <h2 id="obra-pdf-title" className="text-base font-semibold text-slate-900">Relatório executivo da obra</h2>
            <div className="flex flex-wrap gap-2">
              {pdfUrl && <a href={pdfUrl} download={pdfPreview.filename} className="rounded-lg bg-blue-700 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-800">Baixar PDF</a>}
              <button type="button" onClick={() => setPdfPreview(null)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700">Fechar</button>
            </div>
          </header>
          <div className="h-[75dvh] overflow-auto bg-slate-100 p-4">
            {previewStatus === 'loading' && <p role="status" className="text-center text-sm text-slate-700">Carregando prévia…</p>}
            {previewStatus === 'error' && <p role="alert" className="text-center text-sm text-slate-800">A prévia não pôde ser exibida. Use Baixar PDF para abrir o relatório.</p>}
            <div ref={pdfPages} className="space-y-4" aria-label="Páginas do relatório executivo" />
          </div>
        </>}
      </dialog>
      {/* Obra Header & Actions */}
      <section aria-label="Identificação e ações da obra" className="rounded-xl surface-card overflow-hidden">
        <div className="bg-[#101B31] px-5 py-5 sm:px-7 sm:py-6">
          <div className="flex flex-wrap items-center gap-3 mb-3">
            <button type="button" onClick={onBack} className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300 hover:text-white transition-colors">
              <ArrowLeft className="h-3.5 w-3.5" />
              Voltar ao Portfólio
            </button>
            <span className="rounded-md bg-white/10 px-2.5 py-1 font-mono text-xs font-semibold text-blue-200">{obra.code}</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white break-words">{obra.name}</h1>
        </div>

        <div className="px-5 py-5 sm:px-7">
          <dl className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-x-6 gap-y-4">
            <div className="min-w-0">
              <dt className="text-[11px] uppercase tracking-wider font-semibold text-slate-500">Cliente</dt>
              <dd className="mt-1 text-sm font-semibold text-slate-900 break-words">{obra.client}</dd>
            </div>
            <div className="min-w-0">
              <dt className="text-[11px] uppercase tracking-wider font-semibold text-slate-500">Localização</dt>
              <dd className="mt-1 text-sm font-semibold text-slate-900 break-words">{obra.location}</dd>
            </div>
            <div className="min-w-0">
              <dt className="text-[11px] uppercase tracking-wider font-semibold text-slate-500">Responsável</dt>
              <dd className="mt-1 text-sm font-semibold text-slate-900 break-words">{obra.manager && obra.manager.trim() !== "Controladoria" ? obra.manager : "Não informado"}</dd>
            </div>
            <div className="min-w-0">
              <dt className="text-[11px] uppercase tracking-wider font-semibold text-slate-500">Período contratual</dt>
              <dd className="mt-1 flex items-center gap-1.5 text-sm font-semibold text-slate-900 tabular-nums">
                <CalendarRange className="h-4 w-4 text-slate-400 shrink-0" />
                <span>{formatDateBR(obra.startDate)} a {formatDateBR(obra.endDate)}</span>
              </dd>
            </div>
          </dl>
          {(obra.costCenters[0] || obra.scope) && (
            <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 space-y-2 text-sm">
              {obra.costCenters[0] && (
                <p className="break-words"><span className="font-semibold text-slate-600">Centro de custo:</span> <span className="font-semibold text-blue-700">{obra.costCenters[0].code} — {obra.costCenters[0].name}</span></p>
              )}
              {obra.scope && (
                <p className="text-slate-600 leading-relaxed break-words"><span className="font-semibold text-slate-700">Escopo:</span> {obra.scope}</p>
              )}
            </div>
          )}
        </div>

        <div className="border-t border-slate-200 bg-white px-5 py-3 sm:px-7">
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="obra-status-select" className="text-xs font-semibold text-slate-600 mr-1">
              Situação
            </label>
            <select
              id="obra-status-select"
              value={obra.status}
              onChange={(e) => onStatusChange(obra.id, e.target.value as ObraStatus)}
              className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 focus:border-blue-700 focus:outline-none"
            >
              <option value="Em Andamento">Em Andamento</option>
              <option value="Planejamento">Planejamento</option>
              <option value="Concluída">Concluída</option>
              <option value="Pausada">Pausada</option>
            </select>

            <button
              type="button"
              onClick={() => onViewReport(obra.id)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 text-xs font-semibold text-blue-800 hover:bg-blue-100 whitespace-nowrap shrink-0 transition-colors"
            >
              <BarChart2 className="h-3.5 w-3.5" />
              Relatórios
            </button>

            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 transition-colors"
            >
              <Download className="h-3.5 w-3.5" />
              CSV
            </button>

            <button
              type="button"
              data-testid="obra-export-pdf-btn"
              onClick={() => void handleExportReport('pdf')}
              disabled={exporting !== null}
              aria-label={`Exportar relatório da obra ${obra.name} em PDF`}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60 disabled:cursor-wait whitespace-nowrap shrink-0 transition-colors"
            >
              {exporting === 'pdf' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <FileText className="h-3.5 w-3.5" />
              )}
              {exporting === 'pdf' ? 'Gerando PDF...' : 'Visualizar PDF executivo'}
            </button>

            <button
              type="button"
              onClick={() => void handleExportReport('excel')}
              disabled={exporting !== null}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" />
              {exporting === 'excel' ? 'Gerando Excel...' : 'Baixar Excel completo'}
            </button>

            <label className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 text-xs font-bold text-white hover:bg-emerald-800 cursor-pointer whitespace-nowrap shrink-0">
              <Plus className="h-3.5 w-3.5" /> Importar Excel
              <input type="file" accept=".xlsx" aria-label="Importar planilha financeira da obra" className="sr-only" onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file){setFinancialFile(file);setObraTab('ledger');}}} />
            </label>
            <button
              type="button"
              onClick={() => onEditObra(obra)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 transition-colors"
            >
              <Edit3 className="h-3.5 w-3.5" />
              Editar
            </button>

            <button
              type="button"
              onClick={() => onDeleteObra(obra)}
              aria-label={`Excluir obra ${obra.name}`}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-rose-700 hover:border-rose-300 hover:bg-rose-50 whitespace-nowrap shrink-0 transition-colors"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Excluir
            </button>
          </div>
        </div>
        {pdfError && (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs text-rose-700 flex items-center justify-between gap-2"
          >
            <span>{pdfError}</span>
            <button
              type="button"
              onClick={() => setPdfError('')}
              className="font-medium underline shrink-0"
            >
              Fechar
            </button>
          </div>
        )}
      </section>

      <nav aria-label="Abas da obra" className="project-tabs surface-card no-print">
        {([['summary','Visão geral'],['schedule','Cronograma'],['ledger','Movimentações Financeiras'],['measurements','Medições'],['dre','DRE Geral'],['cash','Fluxo de caixa'],['forecast','Projeção final'],['abc','Curva ABC'],['cost-intelligence','Inteligência de Custos'],['alerts','Alertas']] as const).map(([id,label])=><button key={id} type="button" aria-pressed={obraTab===id} onClick={()=>{if(id==='ledger')setFinancialNature(undefined);setObraTab(id);}} className="project-tab">{label}</button>)}
        <button type="button" className="project-tab" onClick={()=>onViewReport(obra.id)}>Relatórios</button>
      </nav>
      {obra.id==='obra-659445b8' && ['summary','ledger'].includes(obraTab) && (
        <section className="surface-card rounded-xl p-4 sm:p-5 space-y-3" aria-label="Insumos e EPI/EPC por origem">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Insumos e EPI/EPC — PROJETELE x Fornecedores</h2>
              <p className="text-xs text-slate-600">Movimentações de 2026, valores líquidos de estornos; não são custos adicionais.</p>
            </div>
            <button type="button" disabled={importedLoading} onClick={refreshImported} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-blue-800 disabled:opacity-50">Atualizar dados</button>
          </div>
          {confirmedImportedObraId!==obra.id ? (
            <p role="status" className="text-sm text-slate-600">{importedError?'Não foi possível carregar os lançamentos.':'Carregando classificação por origem…'}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[530px] text-sm tabular-nums">
                <thead className="bg-slate-50 text-slate-700">
                  <tr><th scope="col" className="p-3 text-left">Segmento</th><th scope="col" className="p-3 text-right">PROJETELE</th><th scope="col" className="p-3 text-right">Fornecedores</th><th scope="col" className="p-3 text-right">Total líquido</th></tr>
                </thead>
                <tbody>
                  {['Insumo','EPI/EPC'].map(family=>{
                    const amounts=['PROJETELE','Fornecedores'].map(origin=>{
                      const nature=family+' - '+origin;
                      const matches=importedRows.filter(row=>row.data_baixa?.startsWith('2026-') && row.categoria_controladoria?.trim()===nature && Number(row.debito)!==0);
                      return {nature,count:matches.length,cents:matches.reduce((sum,row)=>sum+Math.round(Number(row.debito)*100),0)};
                    });
                    return <tr key={family} className="border-b border-slate-200">
                      <th scope="row" className="p-3 text-left font-semibold">{family}</th>
                      {amounts.map(item=><td key={item.nature} className="p-3 text-right">
                        <button type="button" aria-pressed={financialNature===item.nature} onClick={()=>{setFinancialNature(item.nature);setObraTab('ledger');}} className="font-semibold text-blue-800 underline underline-offset-2">{formatCurrency(item.cents/100)}</button>
                        <span className="block text-xs text-slate-500">{item.count} lançamentos</span>
                      </td>)}
                      <td className="p-3 text-right font-bold">{formatCurrency(amounts.reduce((sum,item)=>sum+item.cents,0)/100)}</td>
                    </tr>;
                  })}
                </tbody>
              </table>
              <p className="mt-2 text-xs text-slate-600">Clique no valor para consultar somente os lançamentos daquela origem.</p>
            </div>
          )}
        </section>
      )}
      {obraTab==='ledger' && <FinancialMovements onRemoveManual={onRemoveManual} key={obra.id+":"+ (financialNature??"")} obra={obra} onAddEntry={()=>onAddEntry(obra.costCenters[0]?.id??null,"custo_realizado")} onEditEntry={onEditEntry} customCategories={customCategories} selectedFile={financialFile} natureFilter={financialNature} onClearNature={()=>setFinancialNature(undefined)} onFileConsumed={()=>setFinancialFile(null)} onChanged={()=>setImportedVersion(v=>v+1)} />}
      {awaitingResults && ['summary','dre'].includes(obraTab) && <p className="surface-card p-3 text-amber-800" role="alert">{fpg?.failed||importedError?'Resultado indisponível. Confira a carga das 13 competências e dos pagamentos.':'Carregando pagamentos e provisões das 13 competências…'} <button className="underline" onClick={()=>setImportedVersion(v=>v+1)}>Recarregar dados</button></p>}
      {importedError&&<p role="alert" className="text-amber-700">Movimentações financeiras: {importedError}</p>}
      {fpgRefreshError&&resultsReady&&<p role="status" className="text-amber-700">Não foi possível atualizar as provisões. Exibindo a última conciliação confirmada.</p>}
      {['cash','abc'].includes(obraTab)&&<ImportedFinancialSummary obra={obra} rows={importedRows} mode={obraTab} onViewNature={nature=>{setFinancialNature(nature);setObraTab('ledger');}} contract={obra.contractValue} budget={summary.totalPrevisto}/>}
      {obraTab==='dre'&&importedRows.length>0&&<label className="block surface-card p-4 font-semibold">Base da DRE gerencial <select className="ml-2 rounded border p-1" value={managerial||awaitingResults&&dreMode==='manager'?'manager':dreCash?'cash':'competencia'} onChange={e=>setDreMode(e.target.value)}>{isAngloGold&&<option value="manager">Gerencial — recebimentos menos pagamentos e provisões</option>}<option value="cash">Caixa: receitas recebidas e despesas pagas</option><option value="competencia">Competência: medições e custos cadastrados</option></select></label>}
      {obraTab==='cost-intelligence' && renderCostIntelligence()}
      {obraTab==='forecast' && <FinalProjection key={obra.id} obraId={obra.id} paid={cashflowBreakdown.totalPago} received={displayedRevenue} payable={cashflowBreakdown.totalPendente} receivable={cashflowBreakdown.receitaAReceber} onOpenSchedule={() => setObraTab('schedule')} />}
      {!(obraTab==='dre' && awaitingResults && dreMode==='manager')&&!(obraTab==='abc'&&importedRows.length>0)&&obraTab!=='forecast'&&obraTab!=='cost-intelligence'&&obraTab!=='summary'&&obraTab!=='ledger'&&obraTab!=='measurements'&&<ManagementView onOpenSchedule={() => setObraTab('schedule')} forecastPaid={importedRows.length > 0 ? cashflowBreakdown.totalPago : undefined} cashBasis={obraTab==='dre'&&(dreCash||managerial)&&importedRows.length>0} key={obra.id+'-'+obraTab} obras={[obraTab==='dre'&&managerial&&settledEntries?{...obra,lancamentos:[...settledEntries,...provisions]}:obraTab==='dre'&&dreCash&&importedRows.length?obraFromCash(obra,importedRows):obra]} initialObraId={obra.id} embedded section={obraTab==='schedule'?'schedule':'analysis'} initialTab={obraTab==='schedule'?'plan':obraTab} hideNavigation />}
      {obraTab === 'measurements' && (() => {
        const paid = paidMeasurements;
        const open = measurements.filter(entry => entry.status === 'Pendente');
        const groups = [
          {id:'all' as const, label:'Lançadas', entries:measurements},
          {id:'paid' as const, label:'Já pagas', entries:paid},
          {id:'open' as const, label:'Em aberto', entries:open},
        ];
        const visible = groups.find(group => group.id === measurementFilter)?.entries ?? [];
        const isPool = obra.id === 'obra-659445b8';
        const fiscalKey = (entry:Lancamento) => String(entry.documentNumber??'').replace(/^NF[.\s:-]*/i,'').trim();
        const fiscalNet = (entry:Lancamento) => poolFiscalNet?.[fiscalKey(entry)];
        const fiscalRetention = (entry:Lancamento) => poolFiscalRetention?.[fiscalKey(entry)];
        const fiscalDates = (entry:Lancamento) => poolFiscalDates?.[fiscalKey(entry)];
        const fiscalDate = (value:string|null|undefined) => value?formatDateBR(value):'—';
        const fiscalPaymentDate = (entry:Lancamento) => entry.status==='Pago' ? entry.id.startsWith('imported-cash:') ? formatDateBR(entry.date) : fiscalDate(fiscalDates(entry)?.baixa_planilha) : '—';
        const pendingNet = (entry:Lancamento) => entry.status==='Pago'?0:fiscalNet(entry)===undefined?undefined:Math.max(0,Math.round((fiscalNet(entry)!-measurementReceivedAmount(entry))*100)/100);
        const fiscalSum = (getter:(entry:Lancamento)=>number|undefined) => visible.every(e=>getter(e)!==undefined)?formatCurrency(visible.reduce((sum,e)=>sum+Math.round(getter(e)!*100),0)/100):'—';
        const fiscalMoney = (value:number|undefined) => value===undefined?'—':formatCurrency(value);
        return <section className="surface-card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 p-5 border-b border-slate-200">
            <h2 className="text-lg font-bold">Medições da obra</h2>
            <button type="button" onClick={() => onAddEntry(null,'receita')} className="inline-flex items-center gap-2 rounded-lg bg-blue-700 text-white px-4 py-2 text-sm font-semibold"><Plus className="h-4 w-4"/>Nova medição</button>
          </div>
          <div className="grid gap-3 p-5 sm:grid-cols-3" aria-label="Filtrar medições">
            {groups.map(group => <button type="button" key={group.id} aria-pressed={measurementFilter === group.id} onClick={() => setMeasurementFilter(group.id)} className={'rounded-lg border p-3 text-left ' + (measurementFilter === group.id ? 'border-blue-600 bg-blue-50' : 'border-slate-200')}>
              <span className="block text-sm text-slate-600">{isPool ? group.id==='all'?'Faturadas (bruto)':group.id==='paid'?'Recebidas (líquido)':cashflowBreakdown.receitaAReceberLiquida?'Em aberto (líquido)':'Em aberto (bruto)' : group.label} · {group.entries.length}</span>
              <strong>{formatCurrency(isPool && group.id==='open' && cashflowBreakdown.receitaAReceberLiquida ? cashflowBreakdown.receitaAReceber : group.id === 'paid' ? measurementReceivedTotal(group.entries) : measurementTotal(group.entries))}</strong>
              {isPool && group.id==='open' && cashflowBreakdown.receitaAReceberLiquida && <span className="block text-xs text-slate-500 mt-1">Bruto em aberto: {formatCurrency(measurementTotal(group.entries))}</span>}
            </button>)}
          </div>
          {editingReceipt && <form onSubmit={saveReceipt} className="mx-5 mb-4 flex flex-wrap items-end gap-3 rounded-lg border border-blue-200 bg-blue-50 p-4">
            <p className="w-full text-sm font-semibold">{editingReceipt.documento || formatDateBR(editingReceipt.data_baixa)}</p>
            <label className="grid gap-1 text-sm font-semibold">
              VALOR DA MEDIÇÃO
              <input autoFocus inputMode="decimal" value={measurementAmount} onChange={event => setMeasurementAmount(event.target.value)} className="rounded border border-slate-300 bg-white px-3 py-2" />
            </label>
            <label className="grid gap-1 text-sm font-semibold">
              VALOR RECEBIDO
              <input required inputMode="decimal" value={receiptAmount} onChange={event => setReceiptAmount(event.target.value)} className="rounded border border-slate-300 bg-white px-3 py-2" />
            </label>
            <button type="submit" disabled={savingReceipt} className="rounded bg-blue-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{savingReceipt ? 'Salvando…' : 'Salvar valor'}</button>
            <button type="button" disabled={savingReceipt} onClick={() => setEditingReceipt(null)} className="px-3 py-2 text-sm font-semibold">Cancelar</button>
            {receiptError && <p role="alert" className="w-full text-sm text-rose-700">{receiptError}</p>}
          </form>}
          {visible.length ? <div className="overflow-x-auto">
            <table className={isPool?'w-full min-w-[1400px] text-sm':'w-full min-w-[760px] text-sm'}>
              <thead><tr>{(isPool?['Emissão da NF','Vencimento previsto','Data da baixa','Descrição','Nº da NF / documento','Situação','VALOR BRUTO','RETENÇÕES','VALOR LÍQUIDO','VALOR RECEBIDO','A RECEBER (LÍQUIDO)','Ações']:['Data da medição / baixa','Descrição','Nº da NF / documento','Situação','VALOR DA MEDIÇÃO','VALOR RECEBIDO','Ações']).map(label => <th key={label} className="p-3 text-left">{label}</th>)}</tr></thead>
              <tbody>{visible.map(entry => <tr key={entry.id} className="border-t border-slate-100">
                {isPool ? <><td className="p-3 whitespace-nowrap">{fiscalDate(fiscalDates(entry)?.emissao)}</td><td className="p-3 whitespace-nowrap font-medium">{fiscalDate(fiscalDates(entry)?.vencimento)}</td><td className="p-3 whitespace-nowrap">{fiscalPaymentDate(entry)}</td></> : <td className="p-3 whitespace-nowrap">{formatDateBR(entry.date)}</td>}
                <td className="p-3 font-medium">{entry.description}</td>
                <td className="p-3">{entry.documentNumber || '—'}</td>
                <td className="p-3">{entry.status === 'Pago' ? 'Já paga' : entry.status === 'Pendente' ? (entry.receivedAmount ? 'Parcialmente recebida' : 'Em aberto') : 'Prevista'}</td>
                <td className="p-3 font-semibold whitespace-nowrap">{entry.id.startsWith('imported-cash:') ? (importedMeasurements.get(entry.id) == null ? '—' : formatCurrency(Number(importedMeasurements.get(entry.id)))) : formatCurrency(entry.amount)}</td>
                {isPool && <><td className="p-3 whitespace-nowrap">{fiscalMoney(fiscalRetention(entry))}</td><td className="p-3 font-semibold whitespace-nowrap">{fiscalMoney(fiscalNet(entry))}</td></>}
                <td className="p-3 font-semibold whitespace-nowrap">{formatCurrency(measurementReceivedAmount(entry))}</td>
                {isPool && <td className="p-3 font-semibold whitespace-nowrap">{fiscalMoney(pendingNet(entry))}</td>}
                <td className="p-3">{entry.id.startsWith('imported-cash:') ? <div className="grid gap-1">
                  <span className="text-slate-500">Recebimento importado</span>
                  {entry.amount > 0 && <button type="button" disabled={savingReceipt} className="text-left font-semibold text-blue-700" onClick={() => {
                    const row = importedRows.find(item => entry.id === 'imported-cash:' + item.id + ':credito');
                    if (!row) return;
                    setEditingReceipt(row);
                    setMeasurementAmount(row.valor_medicao == null ? '' : Number(row.valor_medicao).toFixed(2).replace('.', ','));
                    setReceiptAmount(Number(row.credito).toFixed(2).replace('.', ','));
                    setReceiptError('');
                  }}>Editar medição</button>}
                </div> : <div className="flex flex-wrap gap-3">
                  {onToggleEntryStatus && entry.status === 'Pendente' && <button type="button" onClick={() => void onToggleEntryStatus(entry)} className="font-semibold text-emerald-700">Marcar como paga</button>}
                  <button type="button" onClick={() => onEditEntry(entry)} className="font-semibold text-blue-700">Editar</button>
                  <button type="button" onClick={() => onDeleteEntry(entry.id,entry.description)} className="font-semibold text-rose-700">Excluir</button>
                </div>}</td>
              </tr>)}</tbody>
              {isPool && <tfoot><tr className="border-t bg-slate-50 font-bold"><td colSpan={6} className="p-3">TOTAL ({visible.length} NFs)</td><td className="p-3 whitespace-nowrap">{formatCurrency(measurementTotal(visible))}</td><td className="p-3 whitespace-nowrap">{fiscalSum(fiscalRetention)}</td><td className="p-3 whitespace-nowrap">{fiscalSum(fiscalNet)}</td><td className="p-3 whitespace-nowrap">{formatCurrency(measurementReceivedTotal(visible))}</td><td className="p-3 whitespace-nowrap">{fiscalSum(pendingNet)}</td><td/></tr></tfoot>}
            </table>
          </div> : <p className="p-8 text-center text-slate-500">{measurements.length ? 'Nenhuma medição nesta situação.' : 'Nenhuma medição cadastrada.'}</p>}
        </section>;
      })()}
      <div className={obraTab==='summary'&&!awaitingResults?'space-y-6':'hidden'}>
      {/* Primary 4-Column Financial Matrix: 3 Pilares + Apuração da Obra */}
      <section aria-label="Resumo financeiro da obra" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div><h2 className="text-lg font-bold text-slate-900">Resumo financeiro</h2><p className="mt-0.5 text-xs text-slate-500">Contrato, orçamento, execução e apuração da obra</p></div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 2xl:grid-cols-4 gap-4">
          {/* 1. Valor Global do Contrato */}
          <div
            data-testid="obra-kpi-valor-contrato"
            className="min-w-0 rounded-xl surface-card-interactive p-5 h-full flex flex-col justify-between gap-2"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="flex min-w-0 items-center gap-2 text-xs font-semibold text-slate-700"><span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-700"><FileText className="h-4 w-4" /></span><span>{variableContract ? 'Faturamento por medição' : 'Valor Global do Contrato'}</span></span>
              <button
                type="button"
                onClick={() => onAddEntry(null, 'receita')}
                className="inline-flex items-center rounded-md bg-blue-50 px-2 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100 whitespace-nowrap shrink-0"
              >
                + Medição
              </button>
            </div>
            <p className="mt-3 text-2xl font-bold font-display tabular-nums tracking-tight text-slate-950 break-words">
              {formatCurrency(variableContract ? totalMeasured : summary.receitaContratada)}
            </p>
            {variableContract ? <p className="mt-4 border-t border-slate-100 pt-3 text-xs text-slate-600">Sem valor global fixo • {measurements.length} medições registradas</p> : <div className="mt-4 border-t border-slate-100 pt-3 space-y-1.5">
              <div className="flex items-center justify-between text-xs text-slate-600 tabular-nums">
                <span>Medido: {formatCurrency(totalMeasured)}</span>
                <span className="font-mono font-semibold text-emerald-700">
                  {formatPercent(percentMeasured)}
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                <div
                  className="h-full rounded-full bg-emerald-600 transition-all duration-300"
                  style={{ width: `${Math.min(100, percentMeasured)}%` }}
                />
              </div>
            </div>}
          </div>

          {/* 2. Valor Previsto */}
          <div
            data-testid="obra-kpi-valor-previsto"
            className="min-w-0 rounded-xl surface-card-interactive p-5 h-full flex flex-col justify-between gap-2"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="flex min-w-0 items-center gap-2 text-xs font-semibold text-slate-700"><span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-700"><CalendarRange className="h-4 w-4" /></span><span>Valor Previsto</span></span>
              {obra.costCenters[0] && (
                <button
                  type="button"
                  onClick={() => onAddEntry(obra.costCenters[0].id, 'custo_previsto')}
                  className="inline-flex items-center rounded-md bg-blue-50 px-2 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100 whitespace-nowrap shrink-0"
                >
                  + Previsto
                </button>
              )}
            </div>
            <p className="mt-3 text-2xl font-bold font-display tabular-nums tracking-tight text-blue-700 break-words">
              {formatCurrency(summary.totalPrevisto)}
            </p>
            {variableContract ? <p className="mt-4 border-t border-slate-100 pt-3 text-xs text-slate-500">Margem final prevista indisponível sem previsão de receita.</p> : <div className="mt-4 border-t border-slate-100 pt-3 space-y-1 text-xs tabular-nums">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500">Margem prev. (Contrato − Prev.)</span>
                <span
                  className={`font-mono font-semibold whitespace-nowrap ${
                    summary.resultadoPrevisto >= -0.005 ? 'text-blue-700' : 'text-rose-700'
                  }`}
                >
                  {formatPercent(summary.margemPrevistaPercent)}
                </span>
              </div>
              <p
                className={`font-mono font-semibold whitespace-nowrap ${
                  summary.resultadoPrevisto >= -0.005 ? 'text-blue-700' : 'text-rose-700'
                }`}
              >
                {formatSignedCurrency(summary.resultadoPrevisto)}
              </p>
            </div>}
          </div>

          {/* 3. Valor Gasto */}
          <div
            data-testid="obra-kpi-valor-gasto"
            className="min-w-0 rounded-xl surface-card-interactive p-5 h-full flex flex-col justify-between gap-2"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="flex min-w-0 items-center gap-2 text-xs font-semibold text-slate-700"><span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-700"><TrendingDown className="h-4 w-4" /></span><span>{isAngloGold ? 'Gasto líquido' : provisionCost ? 'Valor Gasto · com provisões' : hasImportedCash ? 'Valor Gasto · pagamentos' : 'Valor Gasto'}</span></span>
              {obra.costCenters[0] && (
                <button
                  type="button"
                  onClick={() => onAddEntry(obra.costCenters[0].id, 'custo_realizado')}
                  className="inline-flex items-center rounded-md bg-blue-50 px-2 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100 whitespace-nowrap shrink-0"
                >
                  + Gasto
                </button>
              )}
            </div>
            <p className="mt-3 text-2xl font-bold font-display tabular-nums tracking-tight text-slate-950 break-words">
              {formatCurrency(displayedSpend)}{!isAngloGold&&provisionCost>0&&<span className="block text-xs font-medium tracking-normal text-slate-600">Inclui {formatCurrency(provisionCost)} de férias e 13º</span>}
            </p>
            <div className="mt-4 border-t border-slate-100 pt-3 space-y-1.5">
              {!isAngloGold && (<div className="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                <span className="text-slate-500">Saldo (Prev. − Gasto)</span>
                <span
                  className={`font-mono font-semibold whitespace-nowrap ${
                    displayedBudgetBalance >= 0 ? 'text-emerald-700' : 'text-rose-700'
                  }`}
                >
                  {formatSignedCurrency(displayedBudgetBalance)}
                </span>
              </div>)}
              <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    displayedExecution > 100
                      ? 'bg-rose-600'
                      : displayedExecution >= 90
                      ? 'bg-amber-600'
                      : 'bg-emerald-600'
                  }`}
                  style={{
                    width: `${Math.min(100, displayedExecution)}%`,
                  }}
                />
              </div>
            </div>
          </div>

          {/* 4. Apuração da Obra */}
          <div
            data-testid="obra-resultado-card"
            className={`min-w-0 rounded-xl border p-5 surface-card-soft-shadow h-full flex flex-col justify-between gap-2 ${
              isProfit
                ? 'border-emerald-200 bg-gradient-to-br from-emerald-50/70 to-white'
                : isLoss
                ? 'border-rose-200 bg-gradient-to-br from-rose-50/70 to-white'
                : 'border-slate-200 bg-white'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="flex min-w-0 items-center gap-2 text-xs font-semibold text-slate-700"><span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700"><TrendingUp className="h-4 w-4" /></span><span>{usePaidMeasurements ? 'Resultado dos recebimentos' : provisionCost ? 'Lucro gerencial' : hasImportedCash ? 'Lucro' : variableContract ? 'Resultado (Medido − Gasto)' : 'Apuração (Contrato − Gasto)'}</span></span>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs font-semibold shrink-0 ${
                  isProfit
                    ? 'bg-emerald-100 text-emerald-700'
                    : isLoss
                    ? 'bg-rose-100 text-rose-700'
                    : 'bg-slate-100 text-slate-700'
                }`}
              >
                {isProfit ? (
                  <>
                    <Smile className="h-4 w-4 text-emerald-600" />
                    {hasImportedCash ? 'Saldo positivo' : 'Lucro'}
                  </>
                ) : isLoss ? (
                  <>
                    <Frown className="h-4 w-4 text-rose-600" />
                    {hasImportedCash ? 'Saldo negativo' : 'Prejuízo'}
                  </>
                ) : (
                  <>
                    <Minus className="h-3.5 w-3.5" />
                    Equilíbrio
                  </>
                )}
              </span>
            </div>

            <p
              className={`mt-3 text-2xl font-bold font-display tabular-nums tracking-tight break-words ${
                isProfit
                  ? 'text-emerald-700'
                  : isLoss
                  ? 'text-rose-700'
                  : 'text-slate-950'
              }`}
            >
              {formatSignedCurrency(displayedResult)}{provisionCost>0&&<span className="block text-xs font-medium tracking-normal text-slate-600">Após dedução de {formatCurrency(provisionCost)} em provisões</span>}
              {usePaidMeasurements && <span className="block mt-1 text-xs font-medium tracking-normal text-slate-600">{paidMeasurements.length} medições · {formatCurrency(displayedRevenue)} − {formatCurrency(displayedSpend)}</span>}
            </p>

            <div className="mt-4 border-t border-slate-200/70 pt-3 flex items-center justify-between gap-2 text-xs text-slate-600 tabular-nums">
              <span>
                {usePaidMeasurements ? 'Margem sobre recebimentos' : hasImportedCash ? 'Margem sobre recebimentos' : 'Margem real'}{' '}
                <strong className="font-mono text-slate-900">
                  {displayedMargin === null ? '—' : formatPercent(displayedMargin)}
                </strong>
              </span>
              <span className="font-mono">
                <span title={provisionCost ? 'Gasto com provisões ÷ orçamento' : hasImportedCash ? 'Pagamentos ÷ orçamento de custos' : 'Gastos realizados ÷ orçamento de custos'}>{formatPercent(displayedExecution)} {provisionCost ? 'do orçamento com provisões' : hasImportedCash ? 'do orçamento já pago' : 'do orçamento realizado'}</span>
              </span>
            </div>
          </div>
        </div>

        {/* Slim Cashflow & Margin Strip */}
        <div className="rounded-xl surface-card overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-200 bg-slate-50"><h3 className="text-sm font-semibold text-slate-800">Fluxo de caixa e economia</h3></div>
          <div className="grid grid-cols-1 sm:grid-cols-2 2xl:grid-cols-4 gap-px bg-slate-200">
            <div className="px-5 py-4 min-w-0 bg-white">
              <p className="text-xs text-slate-500">{usePaidMeasurements ? 'Valor recebido e a receber' : 'Receita Recebida vs. A Receber'}</p>
              <div className="mt-1 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                <p className="font-display text-lg font-bold tabular-nums text-emerald-700 whitespace-nowrap">
                  {formatCurrency(displayedRevenue)}
                </p>
                <span className="font-mono text-xs tabular-nums text-slate-500 whitespace-nowrap">
                  {obra.id==='obra-659445b8' ? cashflowBreakdown.receitaAReceberLiquida ? 'A rec. líquido:' : 'A rec. bruto:' : 'A rec.:'} {formatCompactCurrency(cashflowBreakdown.receitaAReceber)}
                </span>
              </div>
            </div>

            <div className="px-5 py-4 min-w-0 bg-white">
              <p className="text-xs text-slate-500">Gasto Quitado vs. A Pagar</p>
              <div className="mt-1 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                <p className="font-display text-lg font-bold tabular-nums text-slate-950 break-words">
                  {formatCurrency(cashflowBreakdown.totalPago)}
                </p>
                <span className="font-mono text-xs tabular-nums text-amber-700 whitespace-nowrap">
                  A pagar: {formatCompactCurrency(cashflowBreakdown.totalPendente)}
                </span>
              </div>
            </div>

            <div className="px-5 py-4 min-w-0 bg-white">
              <p className="text-xs text-slate-500">{usePaidMeasurements?'Resultado dos recebimentos':'Saldo de caixa'}</p>
              <div className="mt-1 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                <p
                  className={`font-display text-lg font-bold tabular-nums whitespace-nowrap ${
                    (displayedRevenue-(usePaidMeasurements?displayedSpend:cashflowBreakdown.totalPago)) >= 0 ? 'text-emerald-700' : 'text-rose-700'
                  }`}
                >
                  {formatSignedCurrency((displayedRevenue-(usePaidMeasurements?displayedSpend:cashflowBreakdown.totalPago)))}
                </p>
                <span className="font-mono text-xs tabular-nums text-slate-500 whitespace-nowrap">
                  {usePaidMeasurements ? paidMeasurements.length + ' medições pagas' : 'Medido: ' + formatSignedCurrency(totalMeasured - summary.totalRealizado)}
                </span>
              </div>
            </div>

            <div className="px-5 py-4 min-w-0 bg-white">
              <p className="text-xs text-slate-500">{provisionCost ? "Saldo orçamentário gerencial" : hasImportedCash ? "Diferença entre o previsto e o pago" : "Diferença entre o previsto e o realizado"}</p>
              <p className="text-xs text-slate-500">Orçamento de custos − {provisionCost ? "pagamentos e provisões" : hasImportedCash ? "pagamentos" : "gastos realizados"}</p>
              <div className="mt-1 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                <p
                  className={`font-display text-lg font-bold tabular-nums whitespace-nowrap ${
                    displayedBudgetBalance >= 0
                      ? 'text-emerald-700'
                      : 'text-rose-700'
                  }`}
                >
                  {formatSignedCurrency(displayedBudgetBalance)}
                </p>
                <span className="text-xs text-slate-500 whitespace-nowrap">
                  {obra.lancamentos.length}{' '}
                  {obra.lancamentos.length === 1 ? 'lançamento' : 'lançamentos'}
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>
      {obraTab === 'summary' && <ImportedFinancialSummary obra={obra} rows={importedRows} mode="summary" onViewNature={nature=>{setFinancialNature(nature);setObraTab("ledger");}} paidSummary={usePaidMeasurements ? {count:paidMeasurements.length,revenue:displayedRevenue,spend:displayedSpend,result:displayedResult,balance:displayedBudgetBalance} : undefined} contract={obra.contractValue} budget={summary.totalPrevisto} />}
      <BudgetControl obra={obra} customCategories={customCategories} paidByCategory={managerialBudget} provisions={provisions.length?provisionItems:undefined} transportBreakdown={transportBreakdown} payrollBreakdown={isAngloGold && payroll?.obraId === obra.id && payroll.totals && settledEntries ? payrollBreakdown : undefined} onViewEntries={nature=>{setFinancialNature(nature);setObraTab('ledger');}} />


      </div>
      <div className={obraTab==='summary'||obraTab==='ledger'?'':'hidden'}>
      {/* Date Range Selector: filters charts & ledger entries */}
      <section
        aria-label="Filtro de intervalo de datas para gráficos e lançamentos"
        data-testid="obra-date-range-filter"
        className="rounded-xl surface-card px-5 py-4"
      >
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="h-9 w-9 rounded-lg bg-blue-50 border border-blue-200/80 flex items-center justify-center shrink-0">
              <CalendarRange className="h-4 w-4 text-blue-700" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Intervalo de Datas (Gráficos e Lançamentos)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {dateRange.isActive ? (
                  <>
                    Exibindo{' '}
                    <strong className="font-mono text-slate-800 tabular-nums">
                      {chartObra.lancamentos.length}
                    </strong>{' '}
                    de {obra.lancamentos.length}{' '}
                    {obra.lancamentos.length === 1 ? 'lançamento' : 'lançamentos'} no período
                    {dateRange.wasSwapped && (
                      <span className="text-amber-700"> (datas ajustadas em ordem cronológica)</span>
                    )}
                    .
                  </>
                ) : (
                  'Selecione Data Início e/ou Data Fim para filtrar automaticamente os gráficos e a listagem.'
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label
                htmlFor="obra-date-from"
                className="block text-[11px] font-semibold text-slate-600 mb-1"
              >
                Data Início
              </label>
              <input
                id="obra-date-from"
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="h-9 rounded-lg border border-slate-300 bg-white px-3 font-mono text-xs text-slate-900 focus:border-blue-700 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="obra-date-to"
                className="block text-[11px] font-semibold text-slate-600 mb-1"
              >
                Data Fim
              </label>
              <input
                id="obra-date-to"
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="h-9 rounded-lg border border-slate-300 bg-white px-3 font-mono text-xs text-slate-900 focus:border-blue-700 focus:outline-none"
              />
            </div>

            {dateRange.isActive && (
              <button
                type="button"
                onClick={() => {
                  setDateFrom('');
                  setDateTo('');
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                Limpar período
              </button>
            )}
          </div>
        </div>
      </section>

      </div>
      <div className={(obraTab==='ledger'||(obraTab==='summary'&&!awaitingResults))?'space-y-6':'hidden'}>

      {/* Financial Ledger (Lançamentos da Obra) */}
      <details open className="group rounded-xl surface-card overflow-hidden">
        <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 px-4 py-3 font-semibold text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-blue-600 [&::-webkit-details-marker]:hidden">
          <span>Orçamento da Obra: Previsto e Gasto</span>
          <span className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs text-blue-800 group-open:hidden">Expandir tabela</span>
          <span className="hidden rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs text-blue-800 group-open:inline-block">Recolher tabela</span>
        </summary>
        <div className="flex flex-col gap-4 border-b border-slate-200 px-6 py-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-slate-600">O período filtra os pagamentos. Gastos sem item previsto aparecem separadamente, sem criar verba. Os itens previstos continuam disponíveis para edição.</p>
            <button type="button" onClick={() => onAddEntry(obra.costCenters[0]?.id ?? null, 'custo_previsto')} className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800">
              <Plus className="h-4 w-4" /> Novo item previsto
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                aria-label="Buscar lançamentos da obra"
                value={entrySearch}
                onChange={(e) => setEntrySearch(e.target.value)}
                placeholder="Buscar discriminação, unidade, fornecedor ou NF..."
                className="h-9 w-64 rounded-lg border border-slate-300 bg-white pl-8 pr-3 text-xs text-slate-900 focus:border-blue-700 focus:outline-none"
              />
            </div>

            <select
              aria-label="Filtrar lançamentos por categoria"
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
              {budgetFilterCategories.length > 0 && (
                <optgroup label="Naturezas Personalizadas">
                  {budgetFilterCategories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </optgroup>
              )}
              <option value="receita">Receitas / Medições</option>
            </select>

            {obra.costCenters.length > 1 && (
              <select
                aria-label="Filtrar lançamentos por centro de custo"
                value={ccFilter}
                onChange={(e) => setCcFilter(e.target.value)}
                className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-700 focus:border-blue-700 focus:outline-none"
              >
                <option value="todos">Todos os Centros</option>
                <option value="receita">Apenas Receitas / Medições</option>
                {obra.costCenters.map((cc) => (
                  <option key={cc.id} value={cc.id}>
                    {cc.code} — {cc.name}
                  </option>
                ))}
              </select>
            )}

            {dateRange.isActive && (
              <span className="inline-flex h-9 items-center gap-2 rounded-lg border border-blue-200 bg-blue-50/70 px-3 text-xs font-mono text-blue-800">
                <span>
                  Período: {dateRange.from ? formatDateBR(dateRange.from) : 'Início'} –{' '}
                  {dateRange.to ? formatDateBR(dateRange.to) : 'Atual'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setDateFrom('');
                    setDateTo('');
                  }}
                  aria-label="Limpar filtro de datas"
                  className="rounded p-0.5 text-blue-700 hover:bg-blue-100"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </span>
            )}
          </div>
        </div>

        <div className="tab-panel-enter">
        {visibleBudgetRowCount === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-slate-900">
              Nenhum lançamento encontrado
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {dateRange.isActive
                ? 'Não há lançamentos no intervalo de datas ou nos filtros selecionados.'
                : 'Registre custos realizados, aditivos de orçamento ou medições de receita.'}
            </p>
            <div className="mt-4 flex items-center justify-center gap-3">
              {(
                categoryFilter !== 'todas' ||
                ccFilter !== 'todos' ||
                entrySearch.trim() !== '' ||
                dateRange.isActive) && (
                <button
                  type="button"
                  onClick={() => {
                    setCategoryFilter('todas');
                    setCcFilter('todos');
                    setEntrySearch('');
                    setDateFrom('');
                    setDateTo('');
                  }}
                  className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                >
                  Limpar Filtros
                </button>
              )}
              <button
                type="button"
                onClick={() => onAddEntry(obra.costCenters[0]?.id ?? null, 'custo_realizado')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800 whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                Registrar Lançamento
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="hidden md:block min-w-0 max-w-full overflow-x-auto" tabIndex={0} role="region" aria-label="Tabela do orçamento da obra">
              <table className="w-full min-w-[1480px] table-fixed text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                    <th scope="col" className="w-[6.5%] py-3 pl-3 pr-2">Data</th>
                    <th scope="col" className="w-[7.5%] py-3 px-3">Tipo</th>
                    <th scope="col" className="w-[14%] py-3 px-3">Centro de Custo</th>
                    <th scope="col" className="w-[15.5%] py-3 px-3">Discriminação e Documento</th>
                    <th scope="col" className="w-[9%] py-3 px-3 text-right">Qtd. / Un.</th>
                    <th scope="col" className="w-[9%] py-3 px-3 text-right">Previsto</th>
                    <th scope="col" className="w-[9%] bg-slate-100 px-3 py-3 text-right text-xs font-bold text-slate-900">Gasto</th>
                    <th scope="col" className="w-[9%] bg-rose-50 px-3 py-3 text-right text-rose-800">Valor ultrapassado</th>
                    <th scope="col" className="w-[7%] bg-rose-50 px-3 py-3 text-right text-rose-800">% ultrapassada</th>
                    <th scope="col" className="w-[8%] py-3 px-3 text-center">Status</th>
                    <th scope="col" className="w-[5.5%] py-3 px-2 text-center">Ação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filteredEntries.map((entry) => {
                    const overrun = budgetOverrunById.get(entry.id);
                    const cc = entry.costCenterId ? ccMap.get(entry.costCenterId) : null;
                    const typeLabel =
                      entry.type === 'custo_realizado'
                        ? 'Valor Gasto'
                        : entry.type === 'custo_previsto'
                        ? 'Valor Previsto'
                        : 'Receita / Medição';
                    const computedUnitPrice =
                      entry.unitPrice !== undefined
                        ? entry.unitPrice
                        : entry.quantity && entry.quantity > 0
                        ? entry.amount / entry.quantity
                        : undefined;

                    return (
                      <tr key={entry.id} className="hover:bg-blue-50/35 transition-colors align-top">
                        <td className="py-3 pl-3 pr-2 font-mono text-xs tabular-nums text-slate-600 whitespace-nowrap">
                          {formatDateBR(entry.date)}
                        </td>
                        <td className="py-3 px-3 text-xs">
                          <span
                            className={`font-medium leading-tight block ${
                              entry.type === 'receita'
                                ? 'text-emerald-700'
                                : entry.type === 'custo_previsto'
                                ? 'text-blue-700'
                                : 'text-slate-800'
                            }`}
                          >
                            {typeLabel}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-xs text-slate-700 min-w-0">
                          {cc ? (
                            <div>
                              <div className="whitespace-normal break-words leading-snug" title={`${cc.code} ${cc.name}`}>
                                <span className="block font-semibold text-slate-600">
                                  {cc.code}
                                </span>
                                {cc.name}
                              </div>
                              <div
                                className="mt-1 text-[11px] text-slate-500 whitespace-normal break-words"
                                title={entry.costCategory || cc.category}
                              >
                                {entry.costCategory || cc.category}
                              </div>
                            </div>
                          ) : (
                            <div>
                              <div className="text-emerald-700 font-medium truncate">Receita</div>
                              <div className="text-[11px] text-slate-500 truncate">Faturamento</div>
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 min-w-0">
                          <div
                            className="text-xs font-semibold text-slate-900 whitespace-normal break-words leading-snug"
                            title={entry.description}
                          >
                            {entry.description}
                          </div>
                          <div
                            className="text-[11px] text-slate-500 mt-1 whitespace-normal break-words"
                            title={`${entry.supplierOrClient} · ${entry.documentNumber}`}
                          >
                            <span>{entry.supplierOrClient}</span>
                            <span aria-hidden="true"> · </span>
                            <span className="font-mono">{entry.documentNumber}</span>
                          </div>
                        </td>
                        <td className="py-3 px-3 text-right">
                          {entry.type !== 'receita' && entry.quantity !== undefined ? (
                            <div>
                              <span className="font-mono text-[11px] tabular-nums font-medium text-slate-900">
                                {formatQuantity(entry.quantity)} {entry.unit || 'un'}
                              </span>
                              {computedUnitPrice !== undefined && (
                                <span className="block mt-0.5 font-mono text-[10px] tabular-nums text-slate-500 leading-snug">
                                  <span className="whitespace-nowrap">{formatCurrency(computedUnitPrice)}</span><wbr />/{entry.unit || 'un'}
                                </span>
                              )}
                            </div>
                          ) : entry.type !== 'receita' && entry.unit ? (
                            <span className="font-mono text-[11px] text-slate-600">{entry.unit}</span>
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
                          className={`py-3 px-3 text-right font-mono text-xs tabular-nums font-semibold whitespace-nowrap ${
                            entry.type === 'receita'
                              ? 'text-emerald-700'
                              : entry.type === 'custo_realizado' || gastoPorPrevisto.has(entry.id)
                              ? 'text-slate-950 font-bold'
                              : 'text-slate-500 font-normal'
                          }`}
                        >
                          {entry.type === 'custo_previsto'
                            ? (gastoPorPrevisto.has(entry.id) ? formatCurrency((gastoPorPrevisto.get(entry.id) ?? 0) / 100) : '—')
                            : formatCurrency(entry.type === 'receita' ? entry.amount : -entry.amount)}
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums whitespace-nowrap font-semibold text-rose-700">
                          {overrun ? formatCurrency(overrun.excessCents / 100) : <span className="font-normal text-slate-400">—</span>}
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums whitespace-nowrap font-semibold text-rose-700">
                          {overrun && overrun.excessPercent !== null ? formatOverrunPercent(overrun.excessPercent) : <span title={overrun ? 'Sem orçamento para calcular percentual' : undefined} className="font-normal text-slate-400">—</span>}
                        </td>
                        <td className="py-3 px-2 text-center">
                          {entry.type === 'custo_previsto' ? (
                            <BudgetEntryStatus amount={entry.amount} expenseCents={gastoPorPrevisto.get(entry.id) ?? 0} />
                          ) : !entry.id.startsWith('imported-cash:') && onToggleEntryStatus ? (
                            <button
                              type="button"
                              onClick={() => void onToggleEntryStatus(entry)}
                              title="Clique para alternar entre Pago e Pendente"
                              className={`mt-0.5 block text-[11px] font-medium hover:underline text-left leading-tight ${
                                entry.status === 'Pago'
                                  ? 'text-emerald-700'
                                  : 'text-amber-700'
                              }`}
                            >
                              {entry.status === 'Pago'
                                ? 'Pago · Reabrir'
                                : 'Pendente · Pagar'}
                            </button>
                          ) : (
                            <span className="mt-0.5 block text-[11px] text-slate-500 leading-tight">
                              {entry.status}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-2 text-center">
                          <div className="inline-flex items-center justify-center gap-1">
                            {entry.id.startsWith('imported-cash:') ? (
                          <button type="button" onClick={() => { setFinancialNature(undefined); setObraTab('ledger'); window.scrollTo(0, 0); }} className="text-xs font-medium text-blue-700 underline">Ver no financeiro</button>
                        ) : (<>
                            <button
                              type="button"
                              onClick={() => onEditEntry(entry)}
                              aria-label={`Editar previsto ${entry.description}`}
                              title="Editar"
                              className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-blue-200 text-blue-700 hover:bg-blue-50"
                            >
                              <Edit3 className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteEntry(entry.id, entry.description)}
                              aria-label={`Excluir lançamento ${entry.description}`}
                              title="Excluir"
                              className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 text-slate-500 hover:bg-rose-50 hover:text-rose-700 transition-colors"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button></>)}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {unbudgetedRows.map(row => {
                    const cc = row.centerId ? ccMap.get(row.centerId) : null;
                    const overrun = budgetOverrunById.get(row.id);
                    return <tr key={row.id} className="align-top hover:bg-blue-50/35">
                      <td className="py-3 pl-3 pr-2 text-slate-400">—</td>
                      <td className="py-3 px-3 font-medium text-slate-800">Valor Gasto</td>
                      <td className="py-3 px-3 text-slate-700 break-words">
                        {cc ? <><span className="block font-semibold text-slate-600">{cc.code}</span>{cc.name}</> : 'Sem centro de custo'}
                        <p className="mt-1 text-[11px] text-slate-500">{row.nature}</p>
                      </td>
                      <td className="py-3 px-3 break-words">
                        <p className="font-semibold text-slate-900">{row.description}</p>
                        <p className="mt-1 text-[11px] text-slate-500">{row.count} {row.count === 1 ? 'lançamento' : 'lançamentos'} · Sem item previsto</p>
                      </td>
                      <td className="py-3 px-3 text-right text-slate-400">—</td>
                      <td className="py-3 px-3 text-right text-slate-400">—</td>
                      <td className="py-3 px-3 text-right font-mono font-bold tabular-nums whitespace-nowrap text-slate-950">{formatCurrency(row.spentCents / 100)}</td>
                      <td className="py-3 px-3 text-right font-semibold tabular-nums whitespace-nowrap text-rose-700">{overrun ? formatCurrency(overrun.excessCents / 100) : '—'}</td>
                      <td className="py-3 px-3 text-right text-slate-400" title="Sem orçamento para calcular percentual">—</td>
                      <td className="py-3 px-2 text-center"><span className="inline-block rounded-md bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-800">Sem orçamento</span></td>
                      <td className="py-3 px-2 text-center"><button type="button" onClick={() => {setFinancialNature(row.nature);setObraTab('ledger');window.scrollTo(0,0);}} className="text-xs font-medium text-blue-700 underline">Ver gastos</button></td>
                    </tr>;
                  })}
                </tbody>
                <tfoot>
                  <tr className="border-t border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-900">
                    <td className="py-3 pl-4 pr-2" colSpan={4}>
                      Subtotal ({visibleBudgetRowCount}{' '}
                      {visibleBudgetRowCount === 1 ? 'registro' : 'registros'})
                    </td>
                    <td className="py-3 px-3" />
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-blue-700 whitespace-nowrap">
                      {formatCurrency(filteredEntriesTotals.previsto)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                      {formatCurrency((Math.round(filteredEntriesTotals.realizado * 100) + unbudgetedSpentCents) / 100)}
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums whitespace-nowrap text-rose-700">{formatCurrency(budgetOverruns.excessCents / 100)}</td>
                    <td className="py-3 px-3 text-right text-slate-400" title="Consulte a tabela de desvios para o percentual dos itens acima do previsto.">—</td>
                    <td colSpan={2} className="py-3 px-2" />
                  </tr>
                </tfoot>
              </table>
            </div>

            <div className="md:hidden divide-y divide-slate-100">
              {filteredEntries.map((entry) => {
                const overrun = budgetOverrunById.get(entry.id);
                const cc = entry.costCenterId ? ccMap.get(entry.costCenterId) : null;
                return (
                  <div key={entry.id} className="px-4 py-3.5 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-900 break-words">
                          {entry.description}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {formatDateBR(entry.date)} ·{' '}
                          {cc ? `${cc.code} (${entry.costCategory || cc.category})` : 'Receita / Medição'}
                        </p>
                      </div>
                      <span
                        className={`font-mono text-xs tabular-nums font-semibold shrink-0 ${
                          entry.type === 'receita'
                            ? 'text-emerald-700'
                            : entry.type === 'custo_previsto'
                            ? 'text-blue-700'
                            : 'text-slate-900'
                        }`}
                      >
                        {entry.type === 'receita'
                          ? `+${formatCurrency(entry.amount)}`
                          : entry.type === 'custo_previsto'
                          ? formatCurrency(entry.amount)
                          : formatCurrency(-entry.amount)}
                      </span>
                    </div>
                    {gastoPorPrevisto.has(entry.id) && <p className="text-xs font-bold text-slate-950">Gasto {formatCurrency((gastoPorPrevisto.get(entry.id) ?? 0) / 100)}</p>}
                    {overrun && <p className="text-xs font-bold text-rose-700">Valor ultrapassado: {formatCurrency(overrun.excessCents / 100)} · {overrun.excessPercent === null ? 'Sem orçamento' : formatOverrunPercent(overrun.excessPercent)}</p>}
                    {entry.type === 'custo_previsto' && <BudgetEntryStatus amount={entry.amount} expenseCents={gastoPorPrevisto.get(entry.id) ?? 0} />}
                    <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                      <span className="truncate">
                        {entry.supplierOrClient} · {entry.documentNumber}
                      </span>
                      <div className="inline-flex items-center gap-2 shrink-0">
                        {!entry.id.startsWith('imported-cash:') && onToggleEntryStatus && entry.type !== 'custo_previsto' && (
                          <button
                            type="button"
                            onClick={() => void onToggleEntryStatus(entry)}
                            className={`font-medium hover:underline ${
                              entry.status === 'Pago' ? 'text-emerald-700' : 'text-amber-700'
                            }`}
                          >
                            {entry.status === 'Pago' ? 'Pago' : 'Pendente'}
                          </button>
                        )}
                        {entry.id.startsWith('imported-cash:') ? (
                          <button type="button" onClick={() => { setFinancialNature(undefined); setObraTab('ledger'); window.scrollTo(0, 0); }} className="text-xs font-medium text-blue-700 underline">Ver no financeiro</button>
                        ) : (<>
                        <button
                          type="button"
                          onClick={() => onEditEntry(entry)}
                          aria-label={`Editar previsto ${entry.description}`}
                          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-50"
                        >
                          <Edit3 className="h-3.5 w-3.5" /> Editar
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteEntry(entry.id, entry.description)}
                          aria-label={`Excluir lançamento ${entry.description}`}
                          className="rounded p-1 text-slate-400 hover:text-rose-700"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button></>)}
                      </div>
                    </div>
                  </div>
                );
              })}
              {unbudgetedRows.map(row => <div key={row.id} className="px-4 py-3.5 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0"><p className="text-xs font-semibold text-slate-900 break-words">{row.description}</p>
                    <p className="text-[11px] text-slate-500">{row.count} {row.count === 1 ? 'lançamento' : 'lançamentos'} · Valor Gasto</p>
                  </div>
                  <span className="font-mono text-xs font-bold tabular-nums whitespace-nowrap text-slate-950">{formatCurrency(row.spentCents / 100)}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded-md bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-800">Sem orçamento</span>
                  <button type="button" onClick={() => {setFinancialNature(row.nature);setObraTab('ledger');window.scrollTo(0,0);}} className="text-xs font-medium text-blue-700 underline">Ver gastos</button>
                </div>
              </div>)}
            </div>
          </>
        )}
        </div>
      </details>
      <BudgetOverrunTable summary={budgetOverruns} />
      </div>
      <div className={obraTab==='summary'?'space-y-6':'hidden'}>
      {/* 1. Evolução Mensal: Valor Previsto vs. Valor Gasto */}
      {!awaitingResults && <>
      <div data-pdf-chart="obra-timeline">
        <ObraTimelineRechartsCard obra={reconciledChartObra} />
      </div>

      {/* 2. Custos por Natureza: Valor Previsto vs. Valor Gasto */}
      <div data-pdf-chart="obra-category-breakdown">
        <CategoryBreakdownChart
          items={categoryBreakdown}
          totalGlobalBudget={chartSummary.totalPrevisto}
          customCategories={customCategories}
          onOpenSettings={onOpenSettings}
          onQuickAction={() =>
            onAddEntry(obra.costCenters[0]?.id ?? null, 'custo_realizado')
          }
          actionLabel="+ Custo Realizado"
        />
      </div>

      </>}
      {/* 3. Gráfico de Receita vs. Custo Mensal */}
      <div data-pdf-chart="obra-monthly-billing">
        {awaitingResults ? (
          <section className="rounded-xl surface-card px-6 py-5">
            <h2 className="text-base font-semibold text-slate-900">Receita recebida vs. custo mensal</h2>
            <p className="mt-2 text-sm text-slate-600" role="status">
              {importedError || fpg?.failed ? 'Não foi possível conciliar os dados mensais. Atualize a página para tentar novamente.' : 'Conciliando os recebimentos, custos e provisões da obra…'}
            </p>
          </section>
        ) : (
          <MonthlyBillingChart
            series={billingSeries}
            cashMode={settledEntries !== null}
            managerialMode={resultsReady}
            onAddMeasurement={() => onAddEntry(null, 'receita')}
          />
        )}
      </div>

      {/* Cost Center: 1 Obra = 1 Centro de Custo */}
      {!awaitingResults && <details open className="group rounded-xl surface-card overflow-hidden">
        <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 px-4 py-3 font-semibold text-slate-900 [&::-webkit-details-marker]:hidden">
          <span>Centro de Custo Único da Obra: Valor Previsto vs. Valor Gasto</span>
          <span className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs text-blue-800 group-open:hidden">Expandir tabela</span>
          <span className="hidden rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs text-blue-800 group-open:inline-block">Recolher tabela</span>
        </summary>
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-200 px-6 py-5">
            <div>
              <p className="text-xs text-slate-500 mt-0.5">
                Soma dos custos previstos e custos realizados lançados neste centro de custo, sem alterar o Valor Global do Contrato.
              </p>
            </div>
            {obra.costCenters.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onEditCostCenter(obra.costCenters[0])}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:border-blue-700 hover:text-blue-700 transition-colors whitespace-nowrap shrink-0"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  Editar Centro de Custo
                </button>
                <button
                  type="button"
                  onClick={() => onAddEntry(obra.costCenters[0].id, 'custo_previsto')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-white px-3.5 py-2 text-xs font-medium text-blue-700 hover:bg-blue-50 transition-colors whitespace-nowrap shrink-0"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Valor Previsto
                </button>
                <button
                  type="button"
                  onClick={() => onAddEntry(obra.costCenters[0].id, 'custo_realizado')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-semibold text-blue-800 hover:bg-blue-100 transition-colors whitespace-nowrap shrink-0"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Valor Gasto
                </button>
              </div>
            )}
          </div>

          {centerSummary.centrosCusto.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <p className="text-sm font-medium text-slate-900">
                Esta obra ainda não possui centro de custo vinculado
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Crie o centro de custo da obra para controlar o Valor Previsto e o Valor Gasto.
              </p>
              <button
                type="button"
                onClick={onAddCostCenter}
                className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800 whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                Criar Centro de Custo
              </button>
            </div>
          ) : (
            <>

            {centerSummary.centrosCusto.length > 1 && (
              <div className="px-6 py-5 border-b border-slate-100 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                  <span className="font-medium text-slate-700">
                    Comparativo Visual por Centro de Custo
                  </span>
                  <div className="flex items-center gap-4">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-xs bg-slate-300" aria-hidden="true" />
                      Previsto
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-xs bg-emerald-600" aria-hidden="true" />
                      Realizado (No Orçamento)
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-xs bg-rose-600" aria-hidden="true" />
                      Realizado (Estourado)
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-3.5">
                  {centerSummary.centrosCusto.map((cc) => {
                    const prevPct = Math.min(100, (cc.previsto / maxCcValue) * 100);
                    const realPct = Math.min(100, (cc.realizado / maxCcValue) * 100);
                    const barColor =
                      cc.situacao === 'estourado'
                        ? 'bg-rose-600'
                        : cc.situacao === 'atencao'
                        ? 'bg-amber-600'
                        : 'bg-emerald-600';

                    return (
                      <div key={cc.id} className="space-y-1">
                        <div className="flex items-baseline justify-between gap-2 text-xs">
                          <span className="font-medium text-slate-800 truncate">
                            <span className="font-mono text-slate-500 mr-1.5">
                              {cc.code}
                            </span>
                            {cc.name}
                          </span>
                          <span className="font-mono tabular-nums text-slate-600 shrink-0">
                            {formatCompactCurrency(cc.realizado)} /{' '}
                            {formatCompactCurrency(cc.previsto)}
                          </span>
                        </div>
                        <div className="space-y-1">
                          <div className="h-2 w-full rounded-xs bg-slate-100 overflow-hidden">
                            <div
                              className="h-full bg-slate-300"
                              style={{ width: `${prevPct}%` }}
                            />
                          </div>
                          <div className="h-2 w-full rounded-xs bg-slate-100 overflow-hidden">
                            <div
                              className={`h-full ${barColor}`}
                              style={{ width: `${realPct}%` }}
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Cost Centers Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="py-3 pl-6 pr-3">Código</th>
                    <th className="py-3 px-3">Centro de Custo</th>
                    <th className="py-3 px-3 text-right">Valor Previsto</th>
                    <th className="py-3 px-3 text-right">Valor Gasto</th>
                    <th className="py-3 px-3 text-right">Saldo</th>
                    <th className="py-3 px-3 text-right">% Exec.</th>
                    <th className="py-3 px-3">Situação</th>
                    <th className="py-3 pl-3 pr-6 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {centerSummary.centrosCusto.map((cc) => (
                    <CostCenterRow
                      key={cc.id}
                      cc={cc}
                      rawCc={ccMap.get(cc.id)!}
                      canDelete={centerSummary.centrosCusto.length > 1}
                      onQuickEntry={() => onAddEntry(cc.id, 'custo_realizado')}
                      onEdit={onEditCostCenter}
                      onDelete={onDeleteCostCenter}
                    />
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t border-slate-200 bg-slate-50/70 text-sm font-semibold text-slate-900">
                    <td className="py-3 pl-6 pr-3 font-mono text-xs text-slate-600">
                      Total
                    </td>
                    <td className="py-3 px-3">
                      {centerSummary.centrosCusto.length === 1
                        ? 'Centro de Custo da Obra'
                        : `${centerSummary.centrosCusto.length} Centros de Custo`}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-blue-700">
                      {formatCurrency(centerSummary.totalPrevisto)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums">
                      {formatCurrency(centerSummary.totalRealizado)}
                    </td>
                    <td
                      className={`py-3 px-3 text-right font-mono tabular-nums ${
                        centerSummary.desvioOrcamentario >= 0
                          ? 'text-emerald-700'
                          : 'text-rose-700'
                      }`}
                    >
                      {formatSignedCurrency(centerSummary.desvioOrcamentario)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums">
                      {formatPercent(centerSummary.percentualOrcamentoConsumido)}
                    </td>
                    <td colSpan={2} className="py-3 pl-3 pr-6" />
                  </tr>
                </tfoot>
              </table>
            </div>
          </>
        )}
      </details>}

      </div>

    </div>
  );
}


/** The breakdown is a display of the same budget rows and cost allocations. */
function BudgetOverrunTable({ summary }: { summary: BudgetOverrunSummary }) {
  const percent = (value: number | null) => value === null ? '—' : formatOverrunPercent(value);
  return (
    <details open className="group rounded-xl surface-card overflow-hidden">
      <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 px-4 py-3 font-semibold text-slate-900 [&::-webkit-details-marker]:hidden">
        <span>Itens que ultrapassaram o orçamento <span className="ml-2 rounded-md bg-rose-50 px-2 py-1 text-xs font-semibold text-rose-700">{summary.rows.length}</span></span>
        <span className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs text-blue-800 group-open:hidden">Expandir tabela</span>
        <span className="hidden rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs text-blue-800 group-open:inline-block">Recolher tabela</span>
      </summary>
      <div className="border-t border-slate-200 px-4 py-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-slate-600">Total excedido nos itens acima do previsto</p>
          <p className="text-xl font-bold tabular-nums text-rose-700">{formatCurrency(summary.excessCents / 100)}</p>
        </div>
        <p className="text-xs leading-relaxed text-slate-600 max-w-lg">Excesso = gasto − previsto. Percentual = excesso ÷ previsto. A tabela segue os filtros do orçamento; gastos sem verba não têm percentual individual.</p>
      </div>
      {summary.rows.length ? (
        <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Itens que ultrapassaram o orçamento">
          <table className="w-full min-w-[760px] text-left text-sm border-collapse">
            <thead><tr className="border-y border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
              <th scope="col" className="py-3 px-4 w-[36%]">Item do orçamento</th>
              <th scope="col" className="py-3 px-3 text-right">Previsto</th>
              <th scope="col" className="py-3 px-3 text-right">Gasto</th>
              <th scope="col" className="py-3 px-3 text-right">Valor excedido</th>
              <th scope="col" className="py-3 px-4 text-right">% acima do orçado</th>
            </tr></thead>
            <tbody className="divide-y divide-slate-100">
              {summary.rows.map(row => <tr key={row.id} className="align-middle hover:bg-rose-50/40">
                <td className="px-4 py-3 whitespace-normal break-words">
                  <p className="font-semibold text-slate-900">{row.description || row.nature}</p>
                  {row.nature && row.nature !== row.description && <p className="mt-0.5 text-xs text-slate-500">{row.nature}</p>}
                </td>
                <td className="px-3 py-3 text-right whitespace-nowrap tabular-nums text-blue-700">{formatCurrency(row.plannedCents / 100)}</td>
                <td className="px-3 py-3 text-right whitespace-nowrap tabular-nums">{formatCurrency(row.spentCents / 100)}</td>
                <td className="px-3 py-3 text-right whitespace-nowrap tabular-nums font-semibold text-rose-700">{formatCurrency(row.excessCents / 100)}</td>
                <td className="px-4 py-3 text-right whitespace-nowrap tabular-nums font-semibold text-rose-700">{row.excessPercent === null ? <span className="text-xs text-amber-800">Sem orçamento</span> : percent(row.excessPercent)}</td>
              </tr>)}
            </tbody>
            <tfoot><tr className="border-t border-slate-300 bg-rose-50 text-sm font-semibold">
              <td className="px-4 py-3">Total dos itens acima do previsto</td>
              <td className="px-3 py-3 text-right whitespace-nowrap tabular-nums">{formatCurrency(summary.plannedCents / 100)}</td>
              <td className="px-3 py-3 text-right whitespace-nowrap tabular-nums">{formatCurrency(summary.spentCents / 100)}</td>
              <td className="px-3 py-3 text-right whitespace-nowrap tabular-nums text-rose-800">{formatCurrency(summary.excessCents / 100)}</td>
              <td className="px-4 py-3 text-right whitespace-nowrap tabular-nums text-rose-800">{percent(summary.excessPercent)}</td>
            </tr></tfoot>
          </table>
        </div>
      ) : <p className="px-4 pb-5 text-sm text-emerald-700">Nenhum dos itens exibidos ultrapassou o valor previsto.</p>}
    </details>
  );
}

/** Display-only budget status; uses the same cents already shown in Gasto. */
function getBudgetEntryStatus(amount: number, expenseCents: number) {
  const plannedCents = Math.round(amount * 100);
  return expenseCents <= 0
    ? { label: 'Sem gasto', color: 'bg-slate-100 text-slate-600' }
    : plannedCents <= 0
      ? { label: 'Gasto sem orçamento', color: 'bg-amber-50 text-amber-800' }
      : expenseCents > plannedCents
        ? { label: 'Acima do orçamento', color: 'bg-rose-50 text-rose-700' }
        : { label: 'Dentro do orçamento', color: 'bg-emerald-50 text-emerald-800' };
}

function BudgetEntryStatus({ amount, expenseCents }: { amount: number; expenseCents: number }) {
  const status = getBudgetEntryStatus(amount, expenseCents);
  return <span className={`inline-block rounded-md px-2 py-1 text-[11px] font-semibold leading-snug ${status.color}`}>{status.label}</span>;
}

interface CostCenterRowProps {
  cc: CentroCustoSummary;
  rawCc: CentroCusto;
  canDelete: boolean;
  onQuickEntry: () => void;
  onEdit: (cc: CentroCusto) => void;
  onDelete: (cc: CentroCusto) => void;
}

function CostCenterRow({
  cc,
  rawCc,
  canDelete,
  onQuickEntry,
  onEdit,
  onDelete,
}: CostCenterRowProps) {
  return (
    <tr className="hover:bg-slate-50/80 transition-colors">
      <td className="py-3.5 pl-6 pr-3 font-mono text-xs font-medium text-slate-600 whitespace-nowrap">
        {cc.code}
      </td>
      <td className="py-3.5 px-3">
        <div className="font-medium text-slate-900">{cc.name}</div>
        <div className="text-xs text-slate-500">
          {cc.category}
          <span aria-hidden="true"> · </span>
          <span>
            {cc.lancamentosCount}{' '}
            {cc.lancamentosCount === 1 ? 'lançamento' : 'lançamentos'}
          </span>
        </div>
      </td>
      <td className="py-3.5 px-3 text-right font-mono tabular-nums font-semibold text-blue-700 whitespace-nowrap">
        {formatCurrency(cc.previsto)}
      </td>
      <td className="py-3.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-950 whitespace-nowrap">
        {formatCurrency(cc.realizado)}
      </td>
      <td
        className={`py-3.5 px-3 text-right font-mono tabular-nums whitespace-nowrap ${
          cc.desvio >= 0 ? 'text-emerald-700' : 'text-rose-700'
        }`}
      >
        {formatSignedCurrency(cc.desvio)}
      </td>
      <td className="py-3.5 px-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
        {formatPercent(cc.percentualExecutado)}
      </td>
      <td className="py-3.5 px-3 whitespace-nowrap">
        {cc.situacao === 'estourado' ? (
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-rose-700">
            <AlertTriangle className="h-3.5 w-3.5" />
            Estourado
          </span>
        ) : cc.situacao === 'atencao' ? (
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700">
            <AlertTriangle className="h-3.5 w-3.5" />
            Atenção
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
            <CheckCircle2 className="h-3.5 w-3.5" />
            No Orçamento
          </span>
        )}
      </td>
      <td className="py-3.5 pl-3 pr-6 text-right whitespace-nowrap">
        <div className="inline-flex items-center gap-1">
          <button
            type="button"
            onClick={onQuickEntry}
            aria-label={`Lançar custo em ${cc.name}`}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-blue-700 hover:text-blue-700 whitespace-nowrap"
          >
            + Lançar
          </button>
          <button
            type="button"
            onClick={() => onEdit(rawCc)}
            aria-label={`Editar centro de custo ${cc.name}`}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <Edit3 className="h-3.5 w-3.5" />
          </button>
          {canDelete && (
            <button
              type="button"
              onClick={() => onDelete(rawCc)}
              aria-label={`Excluir centro de custo ${cc.name}`}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </td>
    </tr>
  );
}





