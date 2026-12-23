function stateInsight(F){
  const sd = stateData(F), b = v => `<b class="n">${Math.round(v * 100)}%</b>`;
  const c = sd.base == null ? null : [sd.L2, sd.by[3], sd.night].filter(o => o.n >= 6 && sd.base - o.w >= .1).sort((x, y) => x.w - y.w)[0];
  return c ? {rows:c.rs,t:"bad", h:c.ins, d:`${c.n} 场${c.what}只赢了 ${b(c.w)}，平时 ${b(sd.base)}`} : null;
}
function tiltHtml(){
  const t = tiltNow(); if(!t || S.tiltX === t.id) return "";
  return `<div class="tilt stackp" role="status"><div><b>${esc(t.h)}</b><p>${esc(t.d)}</p></div><button type="button" class="lnk" data-tiltx="${t.id}">知道了</button></div>`;
}
