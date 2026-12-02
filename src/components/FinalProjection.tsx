import { useEffect, useState } from 'react';
import { planningClient } from './ManagementView';
import { formatCurrency, formatPercent } from '../utils/finance';

type Estimate = { pagar: string; receber: string };
const empty: Estimate = { pagar: '', receber: '' };
function parseMoney(value: string) {
  const normalized = value.trim().replace(',', '.');
  return /^\d{1,13}(\.\d{1,2})?$/.test(normalized) ? Math.round(Number(normalized) * 100) : null;
}

export function FinalProjection({obraId, paid, received, payable, receivable, onOpenSchedule}: {
  obraId: string; paid: number; received: number; payable: number; receivable: number; onOpenSchedule: () => void;
}) {
  const [draft, setDraft] = useState(empty);
  const [simulation, setSimulation] = useState<Estimate | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const db = await planningClient();
        const result = await db.from('obra_projecao_final').select('falta_pagar,falta_receber').eq('obra_id', obraId).maybeSingle();
        if (result.error) throw result.error;
        if (active && result.data) {
          const saved = {pagar: String(result.data.falta_pagar), receber: String(result.data.falta_receber)};
          setDraft(saved);
          setSimulation(saved);
        }
      } catch {
        if (active) setError('Não foi possível carregar a projeção salva.');
      } finally {
        if (active) setBusy(false);
      }
    }
    void load();
    return () => {active = false;};
  }, [obraId]);

  async function calculate(save: boolean) {
    const pagar = parseMoney(draft.pagar);
    const receber = parseMoney(draft.receber);
    setError('');
    setNotice('');
    if (pagar === null || receber === null) {
      setError('Preencha os dois valores com até duas casas decimais. Use 0 quando não houver saldo.');
      return;
    }
    setSimulation(draft);
    if (!save) return;
    setBusy(true);
    try {
      const db = await planningClient();
      const result = await db.from('obra_projecao_final').upsert({obra_id: obraId, falta_pagar: pagar/100, falta_receber: receber/100}, {onConflict:'obra_id'});
      if (result.error) throw result.error;
      setNotice('Projeção salva para esta obra.');
    } catch {
      setError('Não foi possível salvar a projeção.');
    } finally {
      setBusy(false);
    }
  }

  const cost = Math.round(paid*100) + (simulation ? parseMoney(simulation.pagar) ?? 0 : 0);
  const revenue = Math.round(received*100) + (simulation ? parseMoney(simulation.receber) ?? 0 : 0);
  return <section className="surface-card space-y-5 p-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-lg font-bold">Projeção final da obra</h2>
      <button type="button" onClick={onOpenSchedule} className="text-sm font-semibold text-blue-700">Consultar cronograma</button>
    </div>
    <dl className="grid gap-3 sm:grid-cols-2">
      <div className="rounded-xl bg-slate-50 p-4"><dt>Já pago</dt><dd className="text-xl font-bold">{formatCurrency(paid)}</dd></div>
      <div className="rounded-xl bg-slate-50 p-4"><dt>Já recebido</dt><dd className="text-xl font-bold">{formatCurrency(received)}</dd></div>
    </dl>
    <div className="grid gap-4 sm:grid-cols-2">
      {([{key:'pagar', label:'Falta pagar', suggestion:payable},{key:'receber', label:'Falta receber', suggestion:receivable}] as const).map(field =>
        <div key={field.key}>
          <label className="grid gap-1 text-sm font-semibold">{field.label}
            <input disabled={busy} inputMode="decimal" value={draft[field.key]} onChange={event => {setDraft(old => ({...old,[field.key]:event.target.value}));setSimulation(null);setNotice('');}} className="rounded-lg border border-slate-300 px-3 py-2" placeholder="0,00"/>
          </label>
          <button disabled={busy} type="button" className="mt-1 text-xs text-blue-700 underline" onClick={() => {setDraft(old => ({...old,[field.key]:field.suggestion.toFixed(2)}));setSimulation(null);setNotice('');}}>Usar saldo em aberto · {formatCurrency(field.suggestion)}</button>
        </div>
      )}
    </div>
    <div className="flex flex-wrap gap-2">
      <button disabled={busy} type="button" onClick={() => void calculate(false)} className="rounded-lg border border-blue-200 px-4 py-2 text-sm font-semibold text-blue-800 disabled:opacity-50">Simular</button>
      <button disabled={busy} type="button" onClick={() => void calculate(true)} className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Salvar projeção</button>
    </div>
    {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
    {notice && <p role="status" className="text-sm text-emerald-700">{notice}</p>}
    {simulation && <dl aria-live="polite" className="grid gap-3 md:grid-cols-3">
      <div className="rounded-xl bg-slate-50 p-4"><dt>Custo final estimado</dt><dd className="text-lg font-bold">{formatCurrency(cost/100)}</dd></div>
      <div className="rounded-xl bg-slate-50 p-4"><dt>Lucro final estimado</dt><dd className={revenue < cost ? 'text-lg font-bold text-rose-700' : 'text-lg font-bold text-emerald-700'}>{formatCurrency((revenue-cost)/100)}</dd></div>
      <div className="rounded-xl bg-slate-50 p-4"><dt>Margem final estimada</dt><dd className="text-lg font-bold">{revenue > 0 ? formatPercent((revenue-cost)/revenue*100) : '—'}</dd></div>
    </dl>}
  </section>;
}
