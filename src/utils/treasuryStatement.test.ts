import test from 'node:test';
import assert from 'node:assert/strict';
import {buildTreasuryStatement} from './treasuryStatement.ts';
const month=(month:string,inflow:number,outflow:number,tax=0)=>({month,inflow,outflow,tax});
test('statement preserves integer cents and separates positive and negative months',()=>{
 const source=[month('2026-02',10000,15000),month('2026-01',20000,3000),month('2026-03',0,-2500)];
 const snapshot=JSON.stringify(source);
 const s=buildTreasuryStatement(source);
 assert.deepEqual(s.dated.map(m=>[m.label,m.net,m.accumulated]),[['01/2026',17000,17000],['02/2026',-5000,12000],['03/2026',2500,14500]]);
 assert.equal(s.net,14500);assert.equal(s.accumulated,s.net);
 assert.equal(s.positiveCount,2);assert.equal(s.negativeCount,1);assert.equal(s.worst?.month,'2026-02');
 assert.equal(JSON.stringify(source),snapshot);
});
test('undated values remain in financial total without becoming a fake month or bank balance',()=>{
 const s=buildTreasuryStatement([month('2025-09',1000,500),month('Sem data',0,100),month('2026-13',20,0)]);
 assert.equal(s.dated.length,1);assert.equal(s.rows.length,2);assert.equal(s.rows[1].accumulated,null);
 assert.equal(s.accumulated,500);assert.equal(s.net,420);assert.equal(s.undated,true);
});
test('same-month amounts aggregate; gaps are not invented and balanced months are counted',()=>{
 const s=buildTreasuryStatement([month('2025-09',100,50),month('2025-09',0,50),month('2025-12',10,20)]);
 assert.equal(s.rows.length,2);assert.equal(s.neutralCount,1);assert.equal(s.negativeCount,1);assert.equal(s.accumulated,-10);
});
test('no data returns no rows and no cumulative position',()=>{
 const s=buildTreasuryStatement([]);
 assert.equal(s.rows.length,0);assert.equal(s.accumulated,null);assert.equal(s.net,0);assert.equal(s.worst,null);
});
