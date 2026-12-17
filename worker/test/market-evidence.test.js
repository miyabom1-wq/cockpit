import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {alignedPrices,sessions,comparePairs} from '../src/services/market-evidence.js';
import {collect,study} from '../src/services/breadth-study.js';
import {classifyBreadth} from '../src/services/regime.js';
const context={window:{}};
vm.runInNewContext(readFileSync(new URL('../../public/market-desk.js',import.meta.url),'utf8'),context);
const desk=context.window.VantageDesk;
test('credit and rotation require matching session endpoints, missing is not zero',()=>{
 const days=sessions(new Date('2026-12-17T12:00Z'));
 assert.equal(days[0],'2026-12-16');
 assert.equal(days[5],'2026-12-09');
 const raw={meta:{symbol:'HYG'},timestamp:days.map(d=>Date.parse(d)/1000),indicators:{adjclose:[{adjclose:days.map((_,i)=>i===0?110:i===20?null:100)}]}};
 assert.equal(alignedPrices(raw,'IEF',days),null);
 const q=comparePairs({HYG:alignedPrices(raw,'HYG',days),IEF:days.map(()=>100)})[0];
 assert.equal(q.d5,10);assert.equal(q.d20,null);
 assert.match(desk.evidenceLines({rows:[q],received:Date.now()})[1],/保留/);
});
test('live labels agree with historical definitions around cutoffs',()=>{
 const date='2026-12-16';
 for(const day of [-2,-1,0,1])for(const week of [-1,0,1])for(const n of [0,4,9,10,13,14,20]){
  const s={market:'us',trade_date:date,kind:'confirmed',complete:true,macro:{'S&P500':{date,change_pct:day,ret5:week,assessment_usable:true}},
   stocks:Array.from({length:20},(_,i)=>({date,change_pct:i<n?1:-1,div25:i<n?1:-1,assessment_usable:true}))};
  const r=classifyBreadth(day,week,20,n,n);
  assert.ok(desk.participation(s).lines[0].includes(r.regime));
 }
});
test('rolling MA warmup, coverage, future censoring and five-session return',()=>{
 const data=Array.from({length:60},(_,i)=>({date:new Date(Date.UTC(2025,0,i+1)).toISOString().slice(0,10),close:i+100}));
 const days={};
 for(let i=0;i<10;i++)collect(days,data);
 assert.equal(days[data[23].date],undefined);
 assert.deepEqual(days[data[24].date],[10,10,10]);
 assert.equal(study(days,data,13,data[59].date),null);
 const r=study(days,data,10,data[29].date);
 assert.equal(r.groups.R8.n,1);assert.equal(r.groups.R8.mean,4.03);
 assert.equal(r.end,data[24].date);
 assert.match(desk.history({result_usable:true,breadth_study:{us:r}})[1],/保留/);
});
