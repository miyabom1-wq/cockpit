import {expectedConfirmedTradingDate,previousTradingDate} from '../data/calendar.js';
import {fetchYahooChart} from '../data/yahoo.js';

const pairs=[
 ['HYG','IEF','ハイイールド債 / 米国債'],['LQD','IEF','投資適格社債 / 米国債'],
 ['RSP','SPY','均等加重 / S&P500'],['IWM','SPY','小型株 / S&P500'],
 ['SOXX','SPY','半導体 / S&P500'],['IGV','SMH','ソフトウェア / 半導体'],
 ['GDX','SPY','金鉱株 / S&P500'],['IAG','GDX','IAMGOLD / 金鉱株'],
 ['COPX','SPY','銅鉱株 / S&P500']
];
export function sessions(now){
 const days=[expectedConfirmedTradingDate('us',now)];
 while(days.length<21)days.push(previousTradingDate('us',new Date(Date.parse(days.at(-1))-86400000)));
 return days;
}
export function alignedPrices(raw,symbol,days){
 if(raw?.meta?.symbol!==symbol)return null;
 const adj=raw.indicators?.adjclose?.[0]?.adjclose||[];
 const quotes=new Map();
 for(const [i,t] of (raw.timestamp||[]).entries()){
  if(!Number.isFinite(t)||!Number.isFinite(adj[i])||adj[i]<=0)continue;
  const date=new Date(t*1000).toISOString().slice(0,10);
  if(quotes.has(date))return null;
  quotes.set(date,adj[i]);
 }
 return days.map(date=>quotes.get(date));
}
export function comparePairs(series){
 return pairs.map(([a,b,label])=>{
  const x=series[a],y=series[b];
  function change(n){
   if(![x?.[0],y?.[0],x?.[n],y?.[n]].every(v=>Number.isFinite(v)&&v>0))return null;
   return +(100*(x[0]/x[n]/(y[0]/y[n])-1)).toFixed(2);
  }
  return {pair:a+'/'+b,label,d5:change(5),d20:change(20)};
 });
}
export async function evidence(now=new Date()){
 const days=sessions(now);
 const cache=globalThis.caches?.default;
 const key='https://vantage-radar.miyab.workers.dev/api/market-evidence?v=1&date='+days[0];
 try{
  const hit=await cache?.match(key);
  if(hit)return await hit.json();
 }catch{}
 const series={},queue=[...new Set(pairs.flatMap(([a,b])=>[a,b]))];
 async function run(){
  while(queue.length){
   const symbol=queue.shift();
   try{series[symbol]=alignedPrices(await fetchYahooChart(symbol,{range:'3mo',cacheTtl:900}),symbol,days)}catch{series[symbol]=null}
  }
 }
 await Promise.all(Array.from({length:5},run));
 const rows=comparePairs(series);
 const value={date:days[0],from5:days[5],from20:days[20],rows};
 const ttl=rows.every(x=>x.d5!=null&&x.d20!=null)?3600:300;
 try{await cache?.put(key,new Response(JSON.stringify(value),{headers:{'Cache-Control':'public, max-age='+ttl}}))}catch{}
 return value;
}
