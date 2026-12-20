import test from 'node:test';
import assert from 'node:assert/strict';
import type {Lancamento,Obra} from '../types/construction';
import type {CashRow} from './cashProjection';
import {ALL_CENTERS,NO_CENTER,scopeEntries,scopedReport,treasuryMetrics,auditMetrics,supplierMetrics} from './strategicMetrics.ts';
const obra={costCenters:[{id:'a',name:'A',code:'1',category:'Equipamentos',plannedBudget:0},{id:'b',name:'B',code:'2',category:'Insumo',plannedBudget:0}]} as Obra;
const entry=(id:string,amount:number,extra:Partial<Lancamento>={}):Lancamento=>({id,amount,costCenterId:'a',costCategory:'Equipamentos',type:'custo_realizado',date:'2026-05-01',description:'Pagamento',supplierOrClient:'ACME',documentNumber:'NF1',status:'Pago',...extra});
test('center filters preserve complete totals and prevent inferred allocation',()=>{
 const entries=[entry('a',100),entry('b',50,{costCenterId:'b'}),entry('imported-cash:1:debito',20),entry('provision-fpg:1',25,{costCenterId:null})];
 assert.equal(scopeEntries(obra,entries,ALL_CENTERS).length,4);
 assert.deepEqual(scopeEntries(obra,entries,'a').map(e=>e.id),['a']);
 assert.equal(scopeEntries(obra,entries,NO_CENTER).length,2);
 const sole={...obra,costCenters:[obra.costCenters[0]]};
 assert.equal(scopeEntries(sole,entries,'a').length,4);
 assert.equal(scopedReport(obra,entries,'a',[{category:'Equipamentos',previsto:75}]).overrunCents,2500);
});
test('treasury separates projected commitments, withholding, and actual cash',()=>{
 const paid=[entry('1',130),entry('2',-30),entry('3',50,{costCategory:'Imposto retido'}),entry('4',200,{type:'receita'}),entry('5',999,{type:'custo_previsto'})];
 const pending=[entry('6',80,{status:'Pendente',date:'2026-05-15'}),entry('7',100,{type:'receita',status:'Pendente',receivedAmount:20}),entry('9',9999,{status:'Pendente',type:'custo_previsto'})];
 const m=treasuryMetrics(paid,pending,'2026-05-01');
 assert.equal(m.outflow,15000);assert.equal(m.tax,5000);assert.equal(m.inflow,20000);assert.equal(m.payable,8000);assert.equal(m.receivable,8000);assert.equal(m.intervals[1].out,8000);
});
test('audits flag matching records but not retained tax as missing budget',()=>{
 const r={id:'1',obra_id:'w',data_baixa:'2026-01-01',contraparte:'ACME',documento:'1',codigo_plano:'1',plano_financeiro:'Pagamento',titulo_parcela:'1/1',credito:0,debito:100} as CashRow;
 const a=auditMetrics([r,{...r,id:'2'},{...r,id:'3',documento:'',debito:-10},{...r,id:'4',documento:'IR',categoria_controladoria:'Imposto retido'}]);
 assert.equal(a.duplicates.length,2);assert.equal(a.unclassified.length,2);assert.equal(a.noDocument.length,1);assert.equal(a.reversals.length,1);
});
test('supplier grouping deducts reversals, excludes provisions and retained tax',()=>{
 const result=supplierMetrics([entry('1',100),entry('2',-20,{supplierOrClient:'acme'}),entry('provision-fpg:1',500),entry('3',80,{costCategory:'Mão de Obra Direta'}),entry('4',40,{costCategory:'Imposto retido'})],false);
 assert.equal(result.length,1);assert.equal(result[0].cents,8000);assert.equal(result[0].gross,10000);
});
