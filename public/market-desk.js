/* Observation only. Uses existing snapshots. No requests, orders or persisted positions. */
window.VantageDesk=(()=>{
 const pairs=[['SOX','S&P500'],['Nasdaq','S&P500'],['TOPIX','日経平均'],['韓国KOSDAQ','韓国KOSPI']];
 const ok=x=>x?.assessment_usable===true&&/^\d{4}-\d\d-\d\d$/.test(x.date)&&
   [x.change_pct,x.ret5].every(v=>['string','number'].includes(typeof v)&&String(v).trim()&&Number.isFinite(+v)&&+v>-100);
 const fmt=n=>(n>0?'+':'')+n.toFixed(2)+'%';
 function report(st){
  const m=st?.macro||{};
  const rows=pairs.map(([a,b])=>{
   const x=m[a],y=m[b];
   const key=a+' / '+b;
   if(!ok(x)||!ok(y)||x.date!==y.date)return key+'　比較保留';
   const rs=100*((100+Number(x.ret5))/(100+Number(y.ret5))-1);
   return key+'　'+fmt(rs)+'（'+x.date.slice(5)+'）';
  });
  const a=m['S&P500'],b=m.SOX,v=m.VIX;
  let regime='判定保留（同日データ待ち）';
  if([a,b,v].every(ok)&&a.date===b.date&&a.date===v.date){
   const aligned=k=>Math.sign(a[k])===Math.sign(b[k])&&Math.sign(a[k])===-Math.sign(v[k])?Math.sign(a[k]):0;
   const d=aligned('change_pct'),w=aligned('ret5');
   regime=d>0?(w>0?'上昇継続':'反発・継続未確認'):d<0?(w<0?'下落継続':'反落・継続未確認'):'方向混在';
  }
  const gate=st?.risk_gate;
  const caution=gate?.block_new_entries===false?'':gate?.block_new_entries?' ／ 新規抑制中':' ／ ゲート未確認';
  return ['米国の短期環境　'+regime+caution,...rows];
 }
 function size(capital,loss,entry,stop,side){
  if(![capital,loss,entry,stop].every(n=>Number.isFinite(n)&&n>0)||loss>capital||
    ![1,-1].includes(side)||side*(entry-stop)<=0)return null;
  const distance=Math.abs(entry-stop)/entry;
  const amount=Math.floor(loss/distance);
  if(!Number.isSafeInteger(amount)||amount<1)return null;
  return {amount,lev:amount/capital,distance};
 }
 let saved={},expanded=false;
 function update(desk){
  const form=desk.querySelector('form');
  saved=Object.fromEntries(new FormData(form));
  const r=size(+saved.capital,+saved.loss,+saved.entry,+saved.stop,+saved.side);
  form.querySelector('output').textContent=r?
    '逆指値幅 '+(100*r.distance).toFixed(2)+'%　理論建玉 '+r.amount.toLocaleString('ja-JP')+'円　実効 '+r.lev.toFixed(2)+'倍':
    '金額と価格を入力してください。買いは取得価格より下、売りは上に逆指値を設定します。';
 }
 function html(st,escape){
  const [headline,...rows]=report(st);
  const fields=[['capital','運用資金（円）'],['loss','許容損失（円）'],['entry','CFD取得価格'],['stop','逆指値']];
  return `<details class="signal-guide" ${expanded?'open':''} ontoggle="VantageDesk.toggle(this.open)" oninput="VantageDesk.update(this)">
  <summary>指数比較・CFD試算 ｜ ${escape(headline)}</summary>
  <div style="padding:12px;line-height:1.8;font-size:12px">
  S&amp;P500・SOXが同方向、VIXが逆方向なら日次と5日で継続性を確認。売買判定には使いません。
  <br><b>指数比の5日変化率</b>${rows.map(x=>'<div>'+escape(x)+'</div>').join('')}
  <hr><form onsubmit="return false"><label>売買方向　<select name="side"><option value="1">買い</option><option value="-1" ${saved.side==='-1'?'selected':''}>売り</option></select></label>
  <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px">
  ${fields.map(([name,label])=>`<label>${label}<input style="width:100%;min-width:0" name="${name}" type="number" min="0" step="any" inputmode="decimal" value="${escape(saved[name]||'')}"></label>`).join('')}</div>
  <output style="display:block;color:var(--teal);font-weight:700" aria-live="polite"></output>
  指数とCFDの価格は異なります。証拠金・取引単位・為替・コストは未反映。急変時の損失は試算を超えます。</form></div></details>`;
 }
 return {report,size,html,update,toggle(open){expanded=open}};
})();
