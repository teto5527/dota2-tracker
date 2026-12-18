/* 对线结果综合经济和经验：两项领先比例取平均。经济领先但经验落后差不多时就是均势；没有经验数据时只看经济 */
const mixPct = (gp, xp, xsum) => xsum > 0 && !bad(xp) ? (gp + xp) / 2 : gp;
function verdict(pct){ const w = S.win / 100, s = S.stomp / 100; return pct >= s ? "stomp" : pct >= w ? "win" : pct <= -s ? "stomped" : pct <= -w ? "lose" : "draw"; }
/* 10 分钟按分路比（对线对位）；20 分钟和全局按位置比（1 号位对 1 号位） */
const laneMode = () => S.T === 10;
const tl = T => T === ALL ? "全场" : T + " 分钟";
const tlb = T => T === ALL ? "全局" : T + " 分钟";
const MU = () => laneMode() ? "对线" : "对位";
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
function posCompare(m, myRad, T){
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

function laneCompare(m, myRad, laneId, t){
  const byG = (a, b) => at(b.g, PAIR_T) - at(a.g, PAIR_T);
  const A = m.players.filter(p => p.rad === myRad && p.lane === laneId).sort(byG);
  const B = m.players.filter(p => p.rad !== myRad && p.lane === laneId).sort(byG);
  const sum = (players, field) => {
    const values = players.map(player => sampleAt(m, player[field], t));
    return values.includes(null) ? null : values.reduce((total, value) => total + value, 0);
  };
  const c = {A, B, sumA:sum(A, "g"), sumB:sum(B, "g"), xA:sum(A, "x"), xB:sum(B, "x"), verdict:null, diff:null, xdiff:null, perHead:false, pairs:[]};
  A.forEach((p, i) => c.pairs.push([p, B.length ? B[Math.min(i, B.length - 1)] : null]));
  if(A.length) B.slice(A.length).forEach(q => c.pairs.push([A[A.length - 1], q, true]));
  else B.forEach(q => c.pairs.push([null, q]));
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
/* 差多少能赢线：把落后换算成「再补几刀」或「少死几次」。
   估算口径：一个正补约 40 经济；少死一次约等于自己多 300 经济、200 经验，对手少 170 经济、150 经验（复活和走回线上的损失加上对手的击杀奖励）。 */
const LH_GOLD = 40, DEATH_SWING = {g:300, x:200, og:170, ox:150};
const VRANK = {stomped:-2, lose:-1, draw:0, win:1, stomp:2};
function laneGap(c, m, me, T){
  if(!c || !c.verdict || !me || VRANK[c.verdict] >= 1) return null;
  const target = c.verdict === "draw" ? "win" : "draw", lane = !!c.A;
  if(!lane && !(c.a && c.b)) return null;
  const nA = lane && c.perHead ? c.A.length : 1, nB = lane && c.perHead ? c.B.length : 1;
  const G0 = lane ? c.sumA : vG(m, c.a, T) || 0, OG0 = lane ? c.sumB : vG(m, c.b, T) || 0;
  const X0 = lane ? c.xA : vX(m, c.a, T) || 0, OX0 = lane ? c.xB : vX(m, c.b, T) || 0;
  const ok = (dG, dX, dOG, dOX) => { const a = (G0 + dG) / nA, b = Math.max(0, OG0 - dOG) / nB, xa = (X0 + dX) / nA, xb = Math.max(0, OX0 - dOX) / nB;
    return VRANK[verdict(mixPct((a - b) / Math.max(a, b, 1), (xa - xb) / Math.max(xa, xb, 1), xa + xb))] >= VRANK[target]; };
  let g = null;
  if(ok(8000, 0, 0, 0)){ let lo = 0, hi = 8000; while(hi - lo > 10){ const mid = (lo + hi) / 2; ok(mid, 0, 0, 0) ? hi = mid : lo = mid; } g = Math.ceil(hi / 10) * 10; }
  const dm = vD(m, me, T) || 0; let deaths = null;
  for(let k = 1; k <= Math.min(dm, 3); k++) if(ok(k * DEATH_SWING.g, k * DEATH_SWING.x, k * DEATH_SWING.og, k * DEATH_SWING.ox)){ deaths = k; break; }
  return {target, g, lh:g == null ? null : Math.max(1, Math.ceil(g / LH_GOLD)), deaths, dm, sup:me.pos >= 4};
}
const myGap = (r, T) => { const an = r.an; if(!an || !an.me) return null; return laneMode() ? laneGap(an.myL, r.m, an.me, T) : laneGap(an.me.pos ? an.pc[an.me.pos] : null, r.m, an.me, T); };
function gapText(g, short){
  if(!g) return "";
  const lhOk = !g.sup && g.lh != null && g.lh <= 60, parts = [];
  if(g.deaths) parts.push(`少死 ${g.deaths} 次`);
  if(lhOk) parts.push(short ? `再补 ${g.lh} 刀` : `再补 ${g.lh} 刀（约 ${fmt(g.g)} 经济）`);
  if(!parts.length) return short ? "" : g.sup && g.g != null && g.g <= 2400 ? `这一路要多约 ${fmt(g.g)} 经济才到${V[g.target][0]}` : `差距较大：这一路要多约 ${fmt(g.g || 8000)} 经济才到${V[g.target][0]}`;
  return parts.join("或") + ` → ${V[g.target][0]}`;
}
/* 我方视角：下路=天辉优势路/夜魇劣势路，上路相反 */
const roleOf = (laneId, rad) => laneId === 2 ? "中路" : (laneId === 1) === rad ? "优势路" : "劣势路";
