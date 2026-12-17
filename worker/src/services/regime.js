export function classifyBreadth(day,week,n,up,above){
  const score=Math.round(100*(up+above)/(2*n));
  const regime=day>0&&week>0?(score>=70?'R8 全面高に近い上昇':score>=50?'R1 上昇優勢':'R3 指数先行'):
   day<=0&&week>0?(score>=50?'R2 押し目候補':'R3 上昇の広がり低下'):
   day>0?(score>=50?'R7 反発初動':'R6 戻り限定'):
   day<=-2&&up/n<=.2?'R5 全面安':day<0&&week<0?'R4 下落優勢':'R6 方向待ち';
  return {score,regime};
}
