function countGaps(P, T, rules){
  const bad = P.filter(r => r.an && BADV(r.an.v)), out = {n:bad.length, d1:0, l10:0, big:0, lh:[]};
  bad.forEach(r => { const g = estimatePlayerGap(r, T, rules); if(!g) return;
    const d1 = g.deaths === 1, l10 = !g.sup && g.lh != null && g.lh <= 10;
    if(d1) out.d1++; if(l10) out.l10++; if(!d1 && !l10 && !(!g.sup && g.lh != null && g.lh <= 15)) out.big++;
    if(!g.sup && g.lh != null) out.lh.push(g.lh); });
  out.lh.sort((a, b) => a - b); out.mid = out.lh.length ? out.lh[out.lh.length >> 1] : null;
  return out;
}
