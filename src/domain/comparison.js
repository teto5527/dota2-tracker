/* 对线结果综合经济和经验：两项领先比例取平均。经济领先但经验落后差不多时就是均势；没有经验数据时只看经济 */
const mixPct = (gp, xp, xsum) => xsum > 0 && Number.isFinite(xp) ? (gp + xp) / 2 : gp;
function classify(pct, rules){ const w = rules.win / 100, s = rules.stomp / 100; return pct >= s ? "stomp" : pct >= w ? "win" : pct <= -s ? "stomped" : pct <= -w ? "lose" : "draw"; }
// A chart can hold its last value. A statistical sample must exist at the requested minute.
function sampleAt(match, series, minute){
  if(match.dur > 0 && minute * 60 > match.dur) return null;
  const value = series?.[minute];
  return Number.isFinite(value) ? value : null;
}

function difference(left, right){
  return Number.isFinite(left) && Number.isFinite(right) ? left - right : null;
}

function vG(m, p, T){
  if(T !== ALL) return sampleAt(m, p.g, T);
  return Number.isFinite(p.nw) ? p.nw : null;
}
function vX(m, p, T){
  if(T !== ALL) return sampleAt(m, p.x, T);
  return Number.isFinite(p.xpm) && m.dur ? Math.round(p.xpm * m.dur / 60) : null;
}
const vLH = (m, p, T) => T === ALL ? p.lh : sampleAt(m, p.lht, T);
const vDN = (m, p, T) => T === ALL ? p.dn : sampleAt(m, p.dnt, T);
const vK = (m, p, T) => T === ALL ? p.k : killsAt(p, T);
const vD = (m, p, T) => T === ALL ? p.d : deathsAt(m, p, T);
function comparePositions(m, myRad, T, rules){
  const verdict = pct => classify(pct, rules);
  const out = {};
  for(let k = 1; k <= 5; k++){
    const a = m.players.find(p => p.rad === myRad && p.pos === k), b = m.players.find(p => p.rad !== myRad && p.pos === k);
    const c = {k, a:a || null, b:b || null, verdict:null, diff:null, xdiff:null, pct:null};
    out[k] = c;
    if(!a || !b) continue;
    const ga = vG(m, a, T), gb = vG(m, b, T);
    if(ga == null || gb == null) continue;
    const xa = vX(m, a, T), xb = vX(m, b, T);
    c.diff = ga - gb;
    c.pct = c.diff / Math.max(ga, gb, 1);
    c.xdiff = difference(xa, xb);
    c.xpct = c.xdiff == null ? null : c.xdiff / Math.max(xa, xb, 1);
    c.mix = mixPct(c.pct, c.xpct, xa + xb);
    c.verdict = verdict(c.mix);
  }
  return out;
}

function pairLanePlayers(A,B){
  // Reserve all standard matchups before filling unusual lanes or missing roles.
  const opposite = [0,3,2,1,5,4], remaining = new Set(B), paired = new Map();
  for(const matches of [
    (p,q)=>p.pos && opposite[p.pos]===q.pos,
    (p,q)=>p.pos && q.pos && (p.pos<=3)===(q.pos<=3),
    ()=>true
  ]){
    for(const p of A){
      if(paired.has(p)) continue;
      const q=B.find(q=>remaining.has(q) && matches(p,q));
      if(q){ paired.set(p,q); remaining.delete(q); }
    }
  }
  return {paired,remaining};
}

function compareLane(m, myRad, laneId, t, rules){
  const verdict = pct => classify(pct, rules);
  const order = (a,b) => (a.pos || 6)-(b.pos || 6) ||
    (b.g[PAIR_T] ?? 0)-(a.g[PAIR_T] ?? 0) || a.slot-b.slot;
  const A = m.players.filter(p => p.rad === myRad && p.lane === laneId).sort(order);
  const B = m.players.filter(p => p.rad !== myRad && p.lane === laneId).sort(order);
  const sum = (players, field) => {
    const values = players.map(player => sampleAt(m, player[field], t));
    return values.includes(null) ? null : values.reduce((total, value) => total + value, 0);
  };
  const c = {A, B, sumA:sum(A, "g"), sumB:sum(B, "g"), xA:sum(A, "x"), xB:sum(B, "x"), verdict:null, diff:null, xdiff:null, perHead:false, pairs:[]};
  const {paired,remaining}=pairLanePlayers(A,B);
  for(const p of A) c.pairs.push([p,paired.get(p) ?? B.at(-1) ?? null]);
  for(const q of remaining) c.pairs.push(A.length ? [A.at(-1),q,true] : [null,q]);
  if(!A.length || !B.length || c.sumA == null || c.sumB == null) return c;
  c.perHead = A.length !== B.length;
  const a = c.perHead ? c.sumA / A.length : c.sumA, b = c.perHead ? c.sumB / B.length : c.sumB;
  c.diff = a - b; c.pct = (a - b) / Math.max(a, b, 1);
  if(c.xA == null || c.xB == null){
    c.mix = c.pct;
    c.verdict = verdict(c.mix);
    return c;
  }
  c.xdiff = c.perHead ? c.xA / A.length - c.xB / B.length : c.xA - c.xB;
  const xa = c.perHead ? c.xA / A.length : c.xA, xb = c.perHead ? c.xB / B.length : c.xB;
  c.xpct = (xa - xb) / Math.max(xa, xb, 1); c.mix = mixPct(c.pct, c.xpct, xa + xb);
  c.verdict = verdict(c.mix);
  return c;
}
// Only describe observed changes on a losing lane. Do not infer missed opportunities.
function laneGoldTrend(c,m){
  if(!c || !["lose","stomped"].includes(c.verdict) || !(c.diff<0)) return null;
  const atFive=players=>{
    const gold=players.map(p=>sampleAt(m,p.g,5));
    if(!gold.length || gold.some(v=>v==null)) return null;
    return gold.reduce((a,b)=>a+b,0)/(c.perHead?gold.length:1);
  };
  const before=difference(atFive(c.A),atFive(c.B));
  if(before==null) return null;
  const after=Math.round(c.diff), change=after-Math.round(before);
  if(Math.abs(change)<300) return null;
  return {before:Math.round(before),after,change,perHead:c.perHead};
}
