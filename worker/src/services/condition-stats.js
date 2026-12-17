// Fixed slices of existing simulations. Do not search for the best cutoff.
export function conditionStats(trades){
  const groups={};
  for(const t of trades){
    if(t.status!=='trade'||!Number.isFinite(t.return_pct)||!['jp','us'].includes(t.market))continue;
    const f=t.features||{},r=f.market_regime;
    const volume=f.vol_ratio;
    const keys=['all'];
    if(['up','weak','neutral'].includes(r))keys.push(r);
    if(Number.isFinite(volume)&&volume>=0)keys.push(volume>=1.5?'high':'low');
    const market=groups[t.market]??={};
    for(const key of keys){
      const row=market[key]??={n:0,wins:0,sum:0};
      row.n++;
      if(t.return_pct>0)row.wins++;
      row.sum+=t.return_pct;
    }
  }
  for(const market of Object.values(groups)){
    for(const [key,{n,wins,sum}] of Object.entries(market)){
      market[key]={n,win:+(100*wins/n).toFixed(1),mean:+(sum/n).toFixed(2)};
    }
  }
  return groups;
}
