/* 10 分钟按分路比（对线对位）；20 分钟和全局按位置比（1 号位对 1 号位） */

const tl = T => T === ALL ? "全场" : T + " 分钟";
const tlb = T => T === ALL ? "全局" : T + " 分钟";
const MU = () => laneMode() ? "对线" : "对位";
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
const kd = (m, p, t) => { const d = deathsAt(m, p, t); return killsAt(p, t) + " / " + (d == null ? "?" : d); };
