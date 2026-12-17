import { classifyBreadth } from './regime.js';
// Accumulate by day, never store individual price histories in the cycle state.
export function collect(days,rows){
 let sum=0,valid=0;
 for(let i=0;i<rows.length;i++){
  const x=rows[i],old=rows[i-25];
  if(old?.close>0&&Number.isFinite(old.close)){sum-=old.close;valid--}
  if(!Number.isFinite(x.close)||x.close<=0)continue;
  sum+=x.close;valid++;
  if(valid!==25)continue;
  const v=days[x.date]??=[0,0,0];
  v[0]++;v[1]+=Number(x.close>rows[i-1].close);v[2]+=Number(x.close>sum/25);
 }
}
export function study(days,bench,total,cutoff){
 if(!days||!total||!bench?.length)return null;
 const groups={},dates=[];
 for(let i=5;i+5<bench.length;i++){
  const {date,close}=bench[i],v=days[date];
  if(bench[i+5].date>cutoff||!v||v[0]<Math.max(10,total*.8)||v[0]>total)continue;
  const [n,u,a]=v;
  const day=100*(close/bench[i-1].close-1),week=100*(close/bench[i-5].close-1);
  const ret=100*(bench[i+5].close/close-1);
  if(![day,week,ret].every(Number.isFinite))continue;
  const code=classifyBreadth(day,week,n,u,a).regime.split(' ')[0];
  dates.push(date);
  for(const k of ['all',code]){
   const row=groups[k]??={n:0,positive:0,sum:0};
   row.n++;row.sum+=ret;row.positive+=Number(ret>0);
  }
 }
 if(!dates.length)return null;
 return {start:dates[0],end:dates.at(-1),total,groups:Object.fromEntries(Object.entries(groups).map(([k,v])=>[k,{n:v.n,mean:+(v.sum/v.n).toFixed(2),positive:+(100*v.positive/v.n).toFixed(1)}]))};
}
