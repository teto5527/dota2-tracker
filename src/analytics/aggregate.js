/* ---------- 汇总 ---------- */
function filterRows(rows,f){
  return rows.filter(r => (!f.review || matchesReviewFilter(r,f.review)) && (!f.hero || r.hero === +f.hero) && (!f.res || (f.res === "w") === r.win) &&
    (!f.pos || (r.an && r.an.pos === +f.pos)) &&
    (!f.lane || (r.an && r.an.v && (f.lane === "good" ? GOODV(r.an.v) : f.lane === "bad" ? BADV(r.an.v) : r.an.v === "draw"))));
}
function aggregateRows(rows,T){
  const P = rows.filter(r => r.an);
  const sk = rows.reduce((s, r) => s + r.k, 0), sd = rows.reduce((s, r) => s + r.d, 0), sa = rows.reduce((s, r) => s + r.a, 0);
  const lanes = P.filter(r => r.an.v), opp = P.filter(r => r.an.opp);
  const vc = {}; lanes.forEach(r => vc[r.an.v] = (vc[r.an.v] || 0) + 1);
  return {n:rows.length, w:rows.filter(r => r.win).length, P, k:sk / (rows.length || 1), d:sd / (rows.length || 1), a:sa / (rows.length || 1), kda:(sk + sa) / Math.max(1, sd),
    gpm:avg(rows.map(r => r.gpm)), xpm:avg(rows.map(r => r.xpm)), kp:avg(P.map(r => r.an.kp)), score:avg(P.map(r => r.an.score)),
    lanes, vc, laneGood:lanes.length ? lanes.filter(r => GOODV(r.an.v)).length / lanes.length : null,
    oppG:avg(opp.map(r => r.an.oppG)), oppX:avg(opp.map(r => r.an.oppX)),
    lhT:avg(P.map(r => vLH(r.m, r.an.me, T))), gT:avg(P.map(r => vG(r.m, r.an.me, T))), xT:avg(P.map(r => vX(r.m, r.an.me, T)))};
}
// Hero history uses the selected snapshot, not the overview's full-match aggregates.
// Cache only phase scores by canonical match identity, so re-rendering filters is cheap
// and replacing a match with newer evidence naturally invalidates the cache.
const heroPhaseCache=new WeakMap();
function heroPhaseRating(row,T){
  const m=row.m;
  if(!m?.parsed || !row.an?.me || m.dur<T*60) return null;
  let cache=heroPhaseCache.get(m);
  if(!cache) heroPhaseCache.set(m,cache=new Map());
  if(!cache.has(T)){
    const frame=tempoFrame(row,T);
    cache.set(T,new Map((frame.ranked??[]).map(e=>[e.player.slot,rating10(e.role?.performance)])));
  }
  return cache.get(T).get(row.an.me.slot)??null;
}
function heroAggregate(rows,T){
  const full=T===ALL;
  const valid=rows.filter(r=>r.an?.me && (full || r.m?.dur>=T*60));
  const snapshots=full ? rows.map(r=>({k:r.k,d:r.d,a:r.a}))
    : T===20 ? valid.map(r=>tempoPlayer(r.m,r.an.me,T)) : [];
  const complete=snapshots.filter(r=>[r.k,r.d,r.a].every(Number.isFinite));
  const sum=k=>complete.reduce((n,r)=>n+r[k],0);
  const results=rows.filter(knownResult);
  const verdicts=valid.filter(r=>r.an.v);
  const mean=values=>avg(values.filter(Number.isFinite));
  return {
    n:rows.length,w:results.filter(r=>r.win).length,resultN:results.length,
    k:mean(snapshots.map(r=>r.k)),d:mean(snapshots.map(r=>r.d)),a:mean(snapshots.map(r=>r.a)),
    kda:complete.length?kdaR(sum("k"),sum("d"),sum("a")):null,
    gpm:mean(rows.map(r=>r.gpm)),xpm:mean(rows.map(r=>r.xpm)),
    lh:full?null:mean(valid.map(r=>vLH(r.m,r.an.me,T))),
    dn:full?null:mean(valid.map(r=>vDN(r.m,r.an.me,T))),
    gold:full?null:mean(valid.map(r=>vG(r.m,r.an.me,T))),
    xp:full?null:mean(valid.map(r=>vX(r.m,r.an.me,T))),
    oppG:mean(valid.map(r=>r.an.oppG)),
    good:verdicts.length?verdicts.filter(r=>GOODV(r.an.v)).length/verdicts.length:null,
    score:mean(valid.map(r=>full?r.an.score:heroPhaseRating(r,T)))
  };
}
function roleAgg(P){
  const o = {}; ROLES.forEach(k => o[k] = {cs:[], my:[]});
  P.forEach(r => LANES.forEach(L => { const k = roleKey(L.id, r.rad), c = r.an.lanes[L.id]; if(c.verdict) o[k].cs.push(c); if(r.an.me.lane === L.id) o[k].my.push(r); }));
  ROLES.forEach(k => { const x = o[k], vc = {}; x.cs.forEach(c => vc[c.verdict] = (vc[c.verdict] || 0) + 1);
    const g = x.cs.filter(c => GOODV(c.verdict)).length, b = x.cs.filter(c => BADV(c.verdict)).length, myV = x.my.filter(r => r.an.v);
    Object.assign(x, {vc, n:x.cs.length, net:x.cs.length ? (g - b) / x.cs.length : null, good:x.cs.length ? g / x.cs.length : null,
      d:avg(x.cs.map(c => c.diff)), x:avg(x.cs.map(c => c.xdiff)), lg:myV.length ? myV.filter(r => GOODV(r.an.v)).length / myV.length : null,
      og:avg(x.my.map(r => r.an.oppG)), ox:avg(x.my.map(r => r.an.oppX)), w:x.my.filter(r => r.win).length}); });
  return o;
}
function posAgg(P){
  const o = {};
  for(let k = 1; k <= 5; k++){
    const cs = P.map(r => r.an.pc[k]).filter(c => c && c.verdict), my = P.filter(r => r.an.me.pos === k), vc = {};
    cs.forEach(c => vc[c.verdict] = (vc[c.verdict] || 0) + 1);
    const g = cs.filter(c => GOODV(c.verdict)).length, b = cs.filter(c => BADV(c.verdict)).length, myV = my.filter(r => r.an.v);
    o[k] = {k, cs, vc, n:cs.length, net:cs.length ? (g - b) / cs.length : null, good:cs.length ? g / cs.length : null,
      d:avg(cs.map(c => c.diff)), x:avg(cs.map(c => c.xdiff)), pct:avg(cs.map(c => c.pct)),
      my, lg:myV.length ? myV.filter(r => GOODV(r.an.v)).length / myV.length : null, og:avg(my.map(r => r.an.oppG)), ox:avg(my.map(r => r.an.oppX)), w:my.filter(r => r.win).length};
  }
  return o;
}
function groupBy(rows, keyFn){ const g = new Map(); rows.forEach(r => { const k = keyFn(r); if(k == null) return; if(!g.has(k)) g.set(k, []); g.get(k).push(r); }); return g; }
const wr = (w, n) => n ? `<span class="${w / n >= .5 ? "up" : "down"}">${Math.round(w / n * 100)}%</span>` : '<span class="mist">—</span>';
const wbar = (w, n) => `<span class="wbar" title="${n ? Math.round(w / n * 100) : 0}% 胜率"><i style="width:${n ? (w / n * 100).toFixed(1) : 0}%"></i></span>`;

const OVERVIEW_WINDOW=25;
function overviewMatches(rows,windows=1){
  return [...rows].sort((a,b)=>b.start-a.start).slice(0,windows*OVERVIEW_WINDOW);
}
const knownResult=r=>typeof r.win==="boolean" && r.m?.winnerKnown!==false;

// Windows are fixed before checking coverage. Missing games never move across windows.
function personalReport(rows,rules,review=lossReview){
  const ordered=overviewMatches(rows,2);
  function sample(group){
    const results=group.filter(knownResult);
    const rated=group.filter(r=>Number.isFinite(r.an?.score));
    const eligible=results.filter(r=>Number.isFinite(r.an?.score));
    const lanes=group.map(r=>{
      const lane=r.an?.me?.lane;
      return lane && r.m?.parsed && r.m.dur>=600 ? compareLane(r.m,r.rad,lane,10,rules)?.verdict : null;
    }).filter(Boolean);
    const decisions=group.filter(r=>r.m?.parsed && Number.isInteger(r.slot)).map(r=>{
      const result=review(r);
      if(!result) return null;
      return !result.provisional && result.pressure?.slot===r.slot && result.pressure.rad===r.rad;
    }).filter(x=>x!==null);
    const metric=(list,value)=>({n:list.length,value:list.length?value:null});
    return [
      metric(results,100*results.filter(r=>r.win).length/results.length),
      metric(rated,avg(rated.map(r=>r.an.score))),
      metric(eligible,eligible.filter(r=>r.win && r.an.mvp==="MVP").length),
      metric(decisions,decisions.filter(Boolean).length),
      metric(lanes,100*lanes.filter(GOODV).length/lanes.length)
    ];
  }
  const current=sample(ordered.slice(0,OVERVIEW_WINDOW)), previous=sample(ordered.slice(OVERVIEW_WINDOW));
  return current.map(({n,value},i)=>{
    const prior=previous[i], count=i===2||i===3;
    const compare=ordered.length===2*OVERVIEW_WINDOW && Math.min(n,prior.n)>=Math.ceil(.8*OVERVIEW_WINDOW) && (!count || n===prior.n);
    return {n,value,delta:compare?Number((value-prior.value).toFixed(i===1?1:0)):null};
  });
}
