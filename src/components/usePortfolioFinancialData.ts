import { useEffect, useState } from 'react';
import { planningClient } from './ManagementView';
import type { Obra } from '../types/construction';
import type { CashRow } from '../utils/cashProjection';
import type { FiscalMeasurement } from '../utils/portfolioFinancialView';

/** Share the same complete ledger and fiscal data between dashboard and reports. */
export function usePortfolioFinancialData(obras: Obra[], refresh = '') {
  const [cashRows, setCashRows] = useState<CashRow[]>([]);
  const [fiscalRows, setFiscalRows] = useState<FiscalMeasurement[]>([]);
  const [cashError, setCashError] = useState('');
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const idsKey = obras.map(obra => obra.id).sort().join('|');
  useEffect(() => {
    let active = true;
    const ids = idsKey ? idsKey.split('|') : [];
    if (!ids.length) { setCashRows([]); setFiscalRows([]); setLoadedKey(idsKey); setCashError(''); return; }
    (async () => {
      const db = await planningClient();
      const result: CashRow[] = [];
      const fiscal: FiscalMeasurement[] = [];
      for (let start = 0; active; start += 500) {
        const q = await db.from('obra_movimentacoes_financeiras').select('*').in('obra_id', ids).order('id').range(start, start + 499);
        if (q.error) throw q.error;
        result.push(...q.data);
        if (q.data.length < 500) break;
      }
      for (let start = 0; active; start += 500) {
        const q = await db.from('obra_medicoes_fiscais').select('obra_id,nf,valor_liquido,competencia,emissao,vencimento').in('obra_id', ids).order('obra_id').order('nf').range(start, start + 499);
        if (q.error) throw q.error;
        fiscal.push(...q.data);
        if (q.data.length < 500) break;
      }
      if (active) {
        setCashRows(result);
        setFiscalRows(fiscal);
        setCashError('');
        setLoadedKey(idsKey);
      }
    })().catch(error => { if (active) setLoadedKey(null); if (active) setCashError(error.message || String(error)); });
    return () => { active = false; };
  }, [idsKey, refresh]);
  return { cashRows, fiscalRows, cashError, financialReady: loadedKey === idsKey };
}
