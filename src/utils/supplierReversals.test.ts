/// <reference types="node" />
import test from 'node:test';
import assert from 'node:assert/strict';
import {supplierMetrics} from './strategicMetrics.ts';
import {canonicalCounterpartyName} from './counterparty.ts';
import type {Lancamento} from '../types/construction';
const entry=(id:string,name:string,amount:number,overrides:Partial<Lancamento>={}):Lancamento=>({id,type:'custo_realizado',status:'Pago',costCenterId:'cc1',costCategory:'Equipamentos',date:'2026-01-10',amount,description:'Almoxarifado - Equipamentos',documentNumber:'ROM.'+id,supplierOrClient:name,...overrides});
test('canonicalizes only the matching counterpart, not transfers or descriptive names',()=>{
  assert.equal(canonicalCounterpartyName('PROJETELE ENGENHARIA S.A.'),'PROJETELE ENGENHARIA');
  assert.equal(canonicalCounterpartyName(' projetele engenharia s a '),'PROJETELE ENGENHARIA');
  assert.equal(canonicalCounterpartyName('PROJETELE ENGENHARIA'),'PROJETELE ENGENHARIA');
  assert.equal(canonicalCounterpartyName('ORIGEM 304 - DESTINO 231'),'ORIGEM 304 - DESTINO 231');
  assert.equal(canonicalCounterpartyName('PAGAMENTO TAG 381 BR - PROJETELE 42.39'),'PAGAMENTO TAG 381 BR - PROJETELE 42.39');
});
test('aggregates the aliases, keeps the negative reversal independent and preserves all net costs',()=>{
 const entries=[entry('a','PROJETELE ENGENHARIA S.A.',125568.51),entry('b','PROJETELE ENGENHARIA',87912),
 entry('c','PROJETELE ENGENHARIA',605000),entry('d','ORIGEM 304 - DESTINO 231',-31811.60),
 entry('e','ORIGEM 304 - DESTINO 295',-2000),entry('f','ORIGEM 304 - DESTINO 315',-110.71),
 entry('g','ORIGEM 304 - DESTINO 329',-338.69),entry('h','ORIGEM 231 - DESTINO 304',76949.37),
 entry('tax','Taxa',500,{costCategory:'IMPOSTO RETIDO'})];
 const rows=supplierMetrics(entries,false);
 const p=rows.find(r=>r.name==='PROJETELE ENGENHARIA')!;
 assert.equal(rows.filter(r=>r.name.startsWith('PROJETELE')).length,1);
 assert.equal(p.gross,81848051);assert.equal(p.cents,81848051);assert.equal(p.positiveCount,3);assert.equal(p.reversalCount,0);
 assert.equal(rows.reduce((total,r)=>total+r.reversals,0),-3426100);
 assert.equal(rows.filter(r=>r.reversalCount>0).length,4);
 const g=rows.find(r=>r.name==='ORIGEM 304 - DESTINO 231')!;
 assert.equal(g.positiveCount,0);assert.equal(g.reversalCount,1);assert.equal(g.cents,-3181160);
 assert.equal(rows.reduce((total,r)=>total+r.cents,0),rows.reduce((total,r)=>total+r.gross+r.reversals,0));
 assert.equal(supplierMetrics(entries,true).reduce((total,r)=>total+r.cents,0),rows.reduce((total,r)=>total+r.cents,0));
});
