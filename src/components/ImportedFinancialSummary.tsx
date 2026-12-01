import React from 'react';
import type {FinancialRow} from '../utils/financialImport';
import {formatCurrency} from '../utils/finance';
export function ImportedFinancialSummary({rows,mode,contract,budget}:{rows:FinancialRow[];mode:string;contract:number;budget:number}){
 if(!rows.length)return null;
 const sum=(k:'credito'|'debito')=>rows.reduce((a,r)=>a+Math.round(Number(r[k])*100),0)/100;
 const credit=sum('credito'),debit=sum('debito');
 const by=(key:(r:FinancialRow)=>string)=>{const m=new Map<string,{credit:number;debit:number}>();for(const r of rows){const k=key(r)||'Não classificado';const x=m.get(k)||{credit:0,debit:0};x.credit+=Math.round(Number(r.credito)*100);x.debit+=Math.round(Number(r.debito)*100);m.set(k,x);}return [...m].map(([k,v])=>({k,credit:v.credit/100,debit:v.debit/100}));};
 const monthly=by(r=>r.data_baixa.slice(0,7)).sort((a,b)=>a.k.localeCompare(b.k));
 const cats=by(r=>r.categoria_controladoria||r.plano_financeiro).filter(r=>r.debit!==0).sort((a,b)=>b.debit-a.debit);
 const suppliers=by(r=>r.contraparte).filter(r=>r.debit!==0).sort((a,b)=>b.debit-a.debit);
 const money=formatCurrency;
 const table=(title:string,items:{k:string;credit:number;debit:number}[],abc=false)=>{let running=0;return <div className="overflow-auto"><h3 className="font-semibold mb-2">{title}</h3><table className="w-full text-sm"><thead><tr><th className="text-left p-2">Item</th>{!abc&&<th className="text-right">Recebimentos</th>}<th className="text-right">Pagamentos</th><th className="text-right">{abc?'Classe / participação':'Saldo'}</th></tr></thead><tbody>{items.map(x=>{const before=running;const share=debit?x.debit/debit*100:0;running+=share;return <tr key={x.k} className="border-t"><td className="p-2">{x.k}</td>{!abc&&<td className="text-right">{money(x.credit)}</td>}<td className="text-right">{money(x.debit)}</td><td className="text-right">{abc?(before<80?'A':before<95?'B':'C')+' · '+share.toFixed(2)+'%':money(x.credit-x.debit)}</td></tr>})}</tbody></table></div>};
 return <section className="surface-card rounded-xl p-5 space-y-4"><h2 className="text-lg font-bold">{mode==='dre'?'Demonstrativo financeiro — regime de caixa':mode==='measurements'?'Recebimentos importados (não são medições físicas)':mode==='abc'?'Curva ABC de pagamentos realizados':mode==='cash'?'Fluxo de caixa realizado e fechamento mensal':'Financeiro realizado — planilha importada'}</h2><p className="text-sm text-slate-500">Fonte: {rows.length} movimentações por data de baixa. Não somadas novamente aos lançamentos manuais por competência. Saldo financeiro não representa lucro contábil.</p><div className="grid grid-cols-2 lg:grid-cols-4 gap-3">{[['Receitas recebidas',credit],['Despesas pagas',debit],['Saldo financeiro',credit-debit],['Orçamento menos pagamentos',budget-debit]].map(([label,value])=><div key={String(label)} className="rounded-xl bg-slate-50 p-4"><p className="text-sm text-slate-500">{label}</p><p className="font-bold text-lg">{money(Number(value))}</p></div>)}</div>
 {mode==='summary'&&<p className="text-sm">Contrato menos recebimentos: {money(contract-credit)}. Diferença financeira não equivale a medição pendente.</p>}
 {mode==='measurements'&&<div className="overflow-auto"><table className="w-full text-sm"><thead><tr><th className="text-left p-2">Data de baixa</th><th className="text-left">Cliente / contraparte</th><th className="text-left">Documento</th><th className="text-right">Recebido</th></tr></thead><tbody>{rows.filter(r=>r.credito!==0).map((r,i)=><tr key={i} className="border-t"><td className="p-2">{r.data_baixa}</td><td>{r.contraparte}</td><td>{r.documento}</td><td className="text-right">{money(r.credito)}</td></tr>)}</tbody></table></div>}
 {(mode==='cash'||mode==='dre')&&table('Fechamento mensal realizado',monthly)}
 {(mode==='dre'||mode==='abc'||mode==='summary')&&table('Pagamentos classificados por natureza',cats,mode==='abc')}
 {mode==='abc'&&table('Pagamentos por fornecedor',suppliers,true)}
 </section>;
}
