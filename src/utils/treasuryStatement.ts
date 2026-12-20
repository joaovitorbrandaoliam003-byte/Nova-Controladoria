/** Values are the original signed integer cents from the treasury's reconciled data. */
export type MonthlyCashFlow = {month:string;inflow:number;outflow:number;tax:number};
export type MonthlyStatementRow = MonthlyCashFlow & {label:string;shortLabel:string;net:number;accumulated:number|null};
const validMonth = (month:string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(month);

/**
 * A presentation-only chronological statement. No synthetic months, balances,
 * receipts, expenses or adjustments are introduced. Undated records remain in
 * the total but cannot be assigned a chronological accumulated value.
 */
export function buildTreasuryStatement(flows:readonly MonthlyCashFlow[]) {
  const grouped=new Map<string,MonthlyCashFlow>();
  for(const flow of flows){
    const month=validMonth(flow.month)?flow.month:'Sem data';
    const current=grouped.get(month)??{month,inflow:0,outflow:0,tax:0};
    current.inflow+=flow.inflow;current.outflow+=flow.outflow;current.tax+=flow.tax;
    grouped.set(month,current);
  }
  let accumulated=0;
  const dated:MonthlyStatementRow[]=[...grouped.values()].filter(m=>validMonth(m.month)).sort((a,b)=>a.month.localeCompare(b.month)).map(m=>{
    const net=m.inflow-m.outflow;
    accumulated+=net;
    return {...m,label:m.month.slice(5)+'/'+m.month.slice(0,4),shortLabel:m.month.slice(5)+'/'+m.month.slice(2,4),net,accumulated};
  });
  const missing=grouped.get('Sem data');
  const rows:MonthlyStatementRow[]=missing?[...dated,{...missing,label:'Sem data válida',shortLabel:'Sem data',net:missing.inflow-missing.outflow,accumulated:null}]:dated;
  const inflow=rows.reduce((s,r)=>s+r.inflow,0);
  const outflow=rows.reduce((s,r)=>s+r.outflow,0);
  const negative=dated.filter(m=>m.net<0),positive=dated.filter(m=>m.net>0);
  return {rows,dated,inflow,outflow,net:inflow-outflow,accumulated:dated.length?accumulated:null,undated:!!missing,positiveCount:positive.length,negativeCount:negative.length,neutralCount:dated.length-positive.length-negative.length,worst:negative.reduce<MonthlyStatementRow|null>((worst,row)=>!worst||row.net<worst.net?row:worst,null)};
}
