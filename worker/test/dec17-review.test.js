import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {usEventsFromDataset} from '../src/services/us-earnings.js';
import {macroFreshness} from '../src/services/macro-freshness.js';
import {evaluateRiskGate} from '../src/services/integrity.js';
const read=file=>readFileSync(new URL('../../public/'+file,import.meta.url),'utf8');
const page=read('index.html');
const ctx=vm.createContext({window:{}});
vm.runInContext(read('market-desk.js'),ctx);
const desk=ctx.window.VantageDesk;
vm.runInContext(page.match(/const pct=.*$/m)[0]+'\n'+page.slice(page.indexOf('const horizonStat='),page.indexOf('function eventTimeLabel')),ctx);
const event=(date,timing)=>usEventsFromDataset({schema:'vantage-us-earnings',generated_at:date,events:[{date,symbol:'MU',time:date+'T12:00:00Z',timing}]},[{symbol:'MU',market:'us'}],Date.parse(date))[0];
test('MU remains visible at 21 JST and during the release window',()=>{
 const e=event('2026-12-17','after_hours');
 assert.equal(e.time,'2026-12-17T21:00:00.000Z');
 assert.equal(ctx.eventEnd(e),Date.parse('2026-12-18T04:59:59.999Z'));
 assert.ok(ctx.eventEnd(e)>Date.parse('2026-12-17T12:00:15Z'));
});
test('US summer session and unspecified times',()=>{
 assert.equal(event('2026-07-16','after_hours').time,'2026-07-16T20:00:00.000Z');
 assert.equal(event('2026-07-16','pre_market').event_until,'2026-07-16T13:29:59.999Z');
 assert.equal(event('2026-07-16','unspecified').event_until,'2026-07-17T03:59:59.999Z');
});
const now=new Date('2026-12-17T12:00:15Z');
const vx={price:22,date:'2026-12-17',price_time:'2026-12-17T11:40:01Z'};
test('VIX premarket cannot pass as a close',()=>{
 const f=macroFreshness('VIX',vx,now);
 assert.match(f.freshness_label,/時間外/);
 assert.equal(f.assessment_usable,false);
 assert.ok(evaluateRiskGate('us',{VIX:vx},now).unavailable.includes('VIX'));
});
test('previous close, session, future timestamps',()=>{
 const f=(t,n=now)=>macroFreshness('VIX',{price:20,date:t.slice(0,10),price_time:t},n);
 assert.equal(f('2026-12-16T21:00:01Z').freshness_label,'直近終値');
 assert.equal(f('2026-12-17T15:14:00Z',new Date('2026-12-17T15:20Z')).assessment_usable,true);
 assert.equal(f('2026-12-17T15:14:00Z').assessment_usable,false);
});
test('A/B by market, zero and missing returns',()=>{
 const items=[null,'',0,-1,2,4].map(return_pct=>({market:'us',entry_lane:'A',outcomes:{d5:{return_pct}}}));
 const lines=ctx.signalReport({items:[...items,{...items[4],market:'jp',entry_lane:'B'}]});
 assert.match(lines[0],/日本 B.*100%.*n=1/);
 assert.match(lines[1],/米国 A.*\+1.0%.*50%.*n=4/);
 assert.match(ctx.signalReport({})[0],/取得できません/);
 assert.match(ctx.signalReport({items:[]})[0],/記録なし/);
});
test('index ratio, date mismatch and missing quote',()=>{
 const q={assessment_usable:true,date:'2026-12-16',change_pct:1,ret5:5};
 const macro={SOX:{...q,ret5:10},'S&P500':q,VIX:{...q,change_pct:-1,ret5:-4}};
 assert.match(desk.report({macro})[0],/上昇継続/);
 assert.match(desk.report({macro})[1],/4.76%/);
 macro.SOX.date='2026-12-17';
 assert.match(desk.report({macro})[1],/保留/);
 macro.SOX={...q,ret5:null};
 assert.match(desk.report({macro})[0],/保留/);
});
test('CFD long and short sizing, invalid stops',()=>{
 for(const d of [1,-1]){
  assert.equal(desk.size(1000000,10000,100,100-d*2,d).amount,500000);
  assert.equal(desk.size(1000000,10000,100,100+d*2,d),null);
  assert.equal(desk.size(1000000,10000,100,100,d),null);
 }
});
test('all embedded scripts parse',()=>{
 for(const [,code] of page.matchAll(/<script>([\s\S]*?)<\/script>/g))new vm.Script(code);
});
test('AI copy includes MU, reports D5 and never treats a distant event as covered',async()=>{
 const mu=event('2026-12-17','after_hours');
 const data={'/api/events':{events:[mu,{name:'later',time:'2027-01-01T01:00:00Z',symbols:['OTHER']}]},
 '/api/positions':{positions:[{symbol:'OTHER'}]},
 '/api/signal-log?limit=300':{items:[{market:'us',entry_lane:'B',outcomes:{d5:{return_pct:2}}}]}};
 let output='';
 Object.assign(ctx,{eventShortDate:t=>t,api:async key=>data[key]||{},VantageDesk:desk,toast(){},setTimeout(){},state:{stage:{},momentum:{},notrade:{}},
 marketState:()=>({}),momentumState:()=>({}),macroFreshness:()=>({}),copyTextReliably:async text=>{output=text},console});
 vm.runInContext("Date.now=()=>Date.parse('2026-12-17T12:00:15Z');"+page.match(/const code=.*$/m)[0]+'\n'+page.slice(page.indexOf('function eventTimeLabel'),page.indexOf('function snapshotPayload'))+'\n'+page.slice(page.indexOf('async function copyAI('),page.indexOf('async function loadMarginSupply(')),ctx);
 await ctx.copyAI({querySelector:()=>null});
 assert.match(output,/MU 決算予定.*米国市場終了後/);
 assert.match(output,/米国 B.*100%.*n=1/);
 assert.match(output,/10日以内の日程未確認.*OTHER/);
});
test('late timestamps of the actual Dec 16 cash index snapshots remain usable',()=>{
 for(const [name,time] of [['SOX','22:15:59'],['S&P500','21:36:38']]){
  const f=macroFreshness(name,{date:'2026-12-16',price:100,price_time:'2026-12-16T'+time+'Z'},now);
  assert.equal(f.assessment_usable,true);
  assert.match(f.freshness_label,/引け後配信/);
 }
});
