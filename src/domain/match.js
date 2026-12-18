function score(p){
  if(!p.bm) return null;
  const w = p.pos >= 4 ? W_SUP : W_CORE; let s = 0, tw = 0;
  for(const k in w){ const v = p.bm[k]; if(v == null) continue; s += w[k] * (k === "deaths_per_min" ? 1 - v : v); tw += w[k]; }
  return tw ? Math.round(s / tw * 100) / 10 : null;
}
function prepareMatch(m){
  for(const rad of [true,false]) assignPositions(m.players.filter(p=>p.rad===rad));
  m.players.forEach(p => p.score = score(p));
  [true, false].forEach(rad => {
    const ps = m.players.filter(p => p.rad === rad && p.score != null).sort((a, b) => b.score - a.score);
    if(ps[0]) ps[0].mvp = rad === m.rw ? "MVP" : "败方MVP";
  });
  m.tkR = m.players.filter(p => p.rad).reduce((s, p) => s + p.k, 0);
  m.tkD = m.players.filter(p => !p.rad).reduce((s, p) => s + p.k, 0);
}
const killsAt = (p, t) => p.kl.filter(e => e[0] <= t * 60).length;
function deathsAt(m, p, t){
  if(p.dl) return p.dl.filter(x => x <= t * 60).length;
  if(!p.heroKey) return null;
  const key = "npc_dota_hero_" + p.heroKey; let n = 0;
  m.players.forEach(q => { if(q.rad !== p.rad) q.kl.forEach(e => { if(e[1] === key && e[0] <= t * 60) n++; }); });
  return n;
}
