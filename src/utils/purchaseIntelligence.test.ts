/// <reference types="node" />
import test from 'node:test';
import assert from 'node:assert/strict';
import {buildPurchaseIntelligence} from './purchaseIntelligence.ts';
import type {Lancamento} from '../types/construction';
import type {CashRow} from './cashProjection';
const entry=(id:string,amount:number,supplier:string,overrides:Partial<Lancamento>={}):Lancamento=>({
 id,type:'custo_realizado',status:'Pago',date:'2026-01-10',amount,supplierOrClient:supplier,
 costCenterId:'cc1',costCategory:'Equipamentos',description:'Parafuso sextavado M12 x 80 inox',documentNumber:'NF '+id,...overrides
});
test('supplier comparisons use positive median and net spend; samples, tax, internal and provision excluded',()=>{
 const items=[entry('a1',100,'Alpha'),entry('a2',300,'ALPHA'),entry('a3',-50,'Alpha'),entry('b1',400,'Beta'),entry('b2',600,'Beta'),
  entry('c1',5,'Gamma'),entry('p',10000,'PROJETELE ENGENHARIA'),entry('g',700,'Other',{description:'apropriação gerencial; pagamento não comprovado'}),
  entry('tax',500,'Tax',{costCategory:'IMPOSTO RETIDO'}),entry('pending',400,'Alpha',{status:'Pendente'}),
  entry('payroll',500,'Person',{costCategory:'Mão de Obra Direta'}),entry('transfer',300,'ORIGEM 304 - DESTINO 231')];
 const result=buildPurchaseIntelligence(items,[],[]);
 assert.equal(result.groups.length,1);const g=result.groups[0];
 assert.equal(g.low?.name,'Alpha');assert.equal(g.high?.name,'Beta');
 assert.equal(g.low?.medianCents,20000);assert.equal(g.high?.medianCents,50000);assert.equal(g.spread,150);
 assert.equal(g.cents,135500);assert.equal(result.externalCents,135500);
 assert.equal(result.excludedInternalCents,1030000);assert.equal(result.excludedReferenceCents,70000);
 assert.equal(result.units.length,0);
});
test('unit price weighted by verified quantity, does not treat generic 1 un or imported debit as price',()=>{
 const items=[entry('a',100,'Alpha',{quantity:10,unit:'un',unitPrice:10}),entry('b',120,'Alpha',{quantity:20,unit:'un',unitPrice:6}),
 entry('c',300,'Beta',{quantity:30,unit:'un',unitPrice:10}),entry('d',2,'Gamma',{quantity:1,unit:'un',unitPrice:2}),
 entry('imported-cash:abc:debito',10,'Gamma',{quantity:10,unit:'un',unitPrice:1})];
 const result=buildPurchaseIntelligence(items,[],[]);
 assert.equal(result.unitCount,3);assert.equal(result.units.length,1);const g=result.units[0];
 assert.equal(g.low.name,'Alpha');assert.equal(g.high.name,'Beta');assert.equal(g.low.unitCents,22000/30);
 assert.equal(g.scenarioCents,8000);
 const reversal=entry('e',-2,'Beta',{documentNumber:'NF c'});
 assert.equal(buildPurchaseIntelligence([...items,reversal],[],[]).units.length,0);
});
test('recognized monthly asset keeps competence, references, and internal costs separate',()=>{
 const source=(id:string,month:string):CashRow=>({id,obra_id:'obra',data_baixa:'2026-08-10',vencimento:null,contraparte:'PROJETELE ENGENHARIA',titulo_parcela:'',documento:'ALUGUEL',codigo_plano:'',plano_financeiro:'Veículos',debito:7992,credito:0,saldo_origem:null,pagina_pdf:null,linha_origem:1,
 descricao_controladoria:'Locação mensal - Volkswagen Polo - TXL1D28 - competência '+month+' - apropriação gerencial, pagamento não comprovado'});
 const ledger=[entry('imported-cash:a:debito',7992,'PROJETELE ENGENHARIA',{costCategory:'Veiculo',date:'2026-08-10'}),entry('imported-cash:b:debito',7992,'PROJETELE ENGENHARIA',{costCategory:'Veiculo',date:'2026-08-10'}),
 entry('c1',55000,'PROJETELE ENGENHARIA',{description:'ALUGUEL DE CAMINHÃO'}),entry('c2',55000,'PROJETELE ENGENHARIA',{description:'ALUGUEL DE CAMINHÃO',date:'2026-02-10'})];
 const r=buildPurchaseIntelligence(ledger,[source('a','01/2026'),source('b','02/2026')],[]);
 assert.equal(r.groups.length,0);assert.equal(r.recurring.length,2);
 const polo=r.recurring.find(g=>g.item.includes('Polo'))!;
 assert.equal(polo.reference,true);assert.equal(polo.totalCents,1598400);assert.equal(polo.months[0].month,'2026-01');
 assert.equal(r.recurring[0].totalCents,11000000);
 assert.equal(buildPurchaseIntelligence(ledger,[],[],'2026-02-01','2026-02-28').recurring.length,0);
});
