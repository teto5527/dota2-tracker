/* 10 分钟按分路比（对线对位）；20 分钟和全局按位置比（1 号位对 1 号位） */

const tl = T => T === ALL ? "全场" : T + " 分钟";
const tlb = T => T === ALL ? "全局" : T + " 分钟";
const MU = () => laneMode() ? "对线" : "对位";
function gapText(g,short){
  if(!g) return "";
  const label=g.perHead?"人均经济差":"经济差";
  return short ? `5–10 分钟 ${label} ${sign(g.before)} → ${sign(g.after)}`
    : `5 分钟 ${sign(g.before)} → 10 分钟 ${sign(g.after)}（变化 ${sign(g.change)}）`;
}
/* 我方视角：下路=天辉优势路/夜魇劣势路，上路相反 */
const roleOf = (laneId, rad) => laneId === 2 ? "中路" : (laneId === 1) === rad ? "优势路" : "劣势路";
const kd = (m, p, t) => { const d = deathsAt(m, p, t); return killsAt(p, t) + " / " + (d == null ? "?" : d); };
