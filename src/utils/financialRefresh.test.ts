import test from 'node:test';
import assert from 'node:assert/strict';
import {financialViewReady,preserveUnchanged,backgroundRefreshDue} from './financialRefresh.ts';
test('a confirmed snapshot remains available during later reads',()=>{
 assert.equal(financialViewReady('obra-a','obra-a',true),true);
 assert.equal(financialViewReady(null,'obra-a',true),false);
 assert.equal(financialViewReady('obra-b','obra-a',true),false);
 assert.equal(financialViewReady('obra-a','obra-a',false),false);
});
test('identical background reads do not create new result arrays',()=>{
 const initial=[{id:'a',valor:100}];
 assert.equal(preserveUnchanged(initial,[{id:'a',valor:100}]),initial);
 assert.notEqual(preserveUnchanged(initial,[{id:'a',valor:200}]),initial);
});
test('background refresh is throttled and never overlaps or runs hidden',()=>{
 assert.equal(backgroundRefreshDue(true,false,1000,61000,60000),true);
 assert.equal(backgroundRefreshDue(true,false,1000,60999,60000),false);
 assert.equal(backgroundRefreshDue(true,true,1000,61000,60000),false);
 assert.equal(backgroundRefreshDue(false,false,1000,61000,60000),false);
});
