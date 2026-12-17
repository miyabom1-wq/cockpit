/* Observation only. No orders or persisted positions. */
window.VantageDesk=(()=>{
 const pairs=[['SOX','S&P500'],['Nasdaq','S&P500'],['TOPIX','日経平均'],['韓国KOSDAQ','韓国KOSPI']];
 const ok=x=>x?.assessment_usable===true&&/^\d{4}-\d\d-\d\d$/.test(x.date)&&
   [x.change_pct,x.ret5].every(v=>['string','number'].includes(typeof v)&&String(v).trim()&&Number.isFinite(+v)&&+v>-100);
 const fmt=n=>(n>0?'+':'')+n.toFixed(2)+'%';
 const number=v=>['string','number'].includes(typeof v)&&String(v).trim()!==''&&Number.isFinite(+v);
 function participation(st){
  const jp=st?.market==='jp',title=jp?'日本':'米国';
  const ix=st?.macro?.[jp?'日経平均':'S&P500'];
  const wait=reason=>({score:null,lines:[title+' ｜ 判定保留　'+reason]});
  if(!['jp','us'].includes(st?.market)||!st.complete||st.is_stale||st.kind!=='confirmed')
   return wait('当日の確定データ待ち');
  if(!ok(ix)||ix.date!==st.trade_date||/場中|時間外/.test(ix.freshness_label||''))return wait('指数の終値と基準日を確認中');
  const all=Object.values(st.stocks||{});
  const usable=all.filter(x=>x?.assessment_usable===true&&x.date===ix.date&&
    x.data_quality?.close_confirmed!==false&&number(x.change_pct)&&number(x.div25));
  const n=usable.length;
  if(n<10||n<all.length*.8)return wait('有効 '+n+'/'+all.length+'銘柄（10銘柄以上・80%以上が必要）');
  const up=usable.filter(x=>+x.change_pct>0).length;
  const above=usable.filter(x=>+x.div25>0).length;
  const day=+ix.change_pct,week=+ix.ret5;
  const score=Math.round(100*(up+above)/(2*n));
  const regime=day>0&&week>0?(score>=70?'R8 全面高に近い上昇':score>=50?'R1 上昇優勢':'R3 指数先行'):
   day<=0&&week>0?(score>=50?'R2 押し目候補':'R3 上昇の広がり低下'):
   day>0?(score>=50?'R7 反発初動':'R6 戻り限定'):
   day<=-2&&up/n<=.2?'R5 全面安':day<0&&week<0?'R4 下落優勢':'R6 方向待ち';
  const gate=st.risk_gate;
  const hold=gate?.block_new_entries!==false||!gate.level||gate.level==='unknown';
  const line=title+' '+ix.date+' ｜ '+regime+' ／ 参加度 '+score+'/100';
  return {score,lines:[line,'上昇 '+up+'/'+n+' ・ 25日線超 '+above+'/'+n+' ・ 集計外 '+(all.length-n)+'銘柄',
   '指数 '+fmt(day)+' ／ 5日 '+fmt(week)+' ・ '+(hold?'新規判定保留・抑制':gate.label||gate.level)]};
 }
 function breadthHtml(st,escape){
  const [title,...detail]=participation(st).lines;
  return `<details class="signal-guide"><summary>${escape(title)}</summary>
  <div style="padding:12px;font-size:12px;line-height:1.8">${detail.map(x=>escape(x)+'<br>').join('')}
  <b>ノーポジションの機会損失を考える目安</b><br>
  登録銘柄の上昇比率と25日線超の比率を等分。点数が高いほど上昇が広く、上昇確率や推奨投資比率は示しません。
  日経平均またはS&amp;P500の日次・5日騰落と参加度（50・70点）で区分。日次−2%以下で上昇銘柄が2割以下の下落局面はR5。未検証の参考区分で、既存の新規抑制を優先します。</div></details>`;
 }
 function conditions(bt){
  if(!bt?.result_usable||bt.using_previous_complete)return [];
  const lines=[];
  for(const [key,s] of Object.entries(bt.strategies||{})){
   for(const [market,label] of [['jp','日本'],['us','米国']]){
    const rows=s.conditions?.[market];
    if(!rows?.all)continue;
    lines.push(label+' '+key.replace('_','→')+' ｜ '+Object.entries({all:'全体',up:'上向き',weak:'弱い',neutral:'その他',high:'出来高1.5倍以上',low:'1.5倍未満'}).flatMap(([k,title])=>{
     const x=rows[k];
     if(!x?.n)return [];
     return [title+' '+(x.n<20?'少数につき保留':fmt(x.mean)+'・勝率'+x.win+'%')+' (n='+x.n+')'];
    }).join(' ／ '));
   }
  }
  return lines;
 }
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
 let latest=null,inflight=null;
 function evidenceLines(snapshot=latest){
  if(!snapshot?.rows?.length||Date.now()-snapshot.received>1800000)return ['未取得・信用と資金循環パネルを開いて更新'];
  const f=v=>Number.isFinite(v)?fmt(v):'保留';
  return ['米国 '+snapshot.date+' 基準 ／ 5日（'+snapshot.from5+'比）・20日（'+snapshot.from20+'比）',
   ...snapshot.rows.map(r=>r.pair+' '+r.label+'　'+f(r.d5)+' ／ '+f(r.d20)),
   '調整後終値の比率変化。社債ETFは金利感応度も異なるため、信用スプレッド実測値や資金流入額として扱わない。'];
 }
 async function loadEvidence(node){
  if(!node.open)return;
  const target=node.querySelector('[data-evidence]');
  target.textContent='米国の確定データを照合中…';
  try{
   if(!latest||Date.now()-latest.received>(latest.rows.every(r=>r.d5!=null&&r.d20!=null)?1800000:300000)){
    inflight??=api('/api/market-evidence').then(data=>{
     if(!Array.isArray(data?.rows)||!data.rows.length)throw Error('unsupported');
     latest={...data,received:Date.now()};
    }).finally(()=>{inflight=null});
    await inflight;
   }
   target.replaceChildren();
   for(const line of evidenceLines()){
    const el=document.createElement('div');
    el.style.cssText='padding:6px 0;border-bottom:1px solid #e0e8eb;font-variant-numeric:tabular-nums';
    el.textContent=line;
    target.append(el);
   }
  }catch(error){
   const reason=error?.status===403?'HTTP 403 でアクセスが拒否されました。':
    error?.status===404||error?.message==='unsupported'?'API が見つからないか応答形式が異なります。Worker の更新状況を確認してください。':
    error?.status?'取得に失敗しました（HTTP '+error.status+'）。':'通信に失敗しました。接続状況を確認してください。';
   target.textContent=reason+' 閉じて再度開くと再試行します。';
  }
 }
 function panel(){
  return '<details class="signal-guide" ontoggle="VantageDesk.loadEvidence(this)"><summary>信用と資金循環 ｜ 米国ETF・金鉱株</summary><div data-evidence style="padding:12px;line-height:1.65;font-size:12px"></div></details>';
 }
 function history(bt){
  if(!bt?.result_usable||bt.using_previous_complete)return [];
  const lines=[];
  for(const [m,title] of [['jp','日経平均'],['us','S&P500']]){
   const s=bt.breadth_study?.[m];
   if(!s?.groups?.all)continue;
   lines.push(title+'　'+s.start+' 〜 '+s.end+' ／ 現在の登録 '+s.total+'銘柄');
   for(const k of ['all','R1','R2','R3','R4','R5','R6','R7','R8']){
    const x=s.groups[k];
    if(!x)continue;
    lines.push((k==='all'?'全対象日':k)+'　'+(x.n<20?'少数につき保留':'平均 '+fmt(x.mean)+' ／ 上昇 '+x.positive+'%')+'　n='+x.n);
   }
  }
  if(lines.length)lines.push('判定日終値から5営業日後の指数変化。現在の登録銘柄で過去を再構成した参考値です。期間重複・生存者バイアスあり。約定、コスト、CFD損益は含みません。');
  return lines;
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
 return {history,evidenceLines,panel,loadEvidence,participation,breadthHtml,conditions,report,size,html,update,toggle(open){expanded=open}};
})();
