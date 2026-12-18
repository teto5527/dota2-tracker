/* ---------- 数据整理 ---------- */
function slim(m){
  const cut = a => (a || []).slice(0, TMAX + 1);
  const bm = b => { if(!b) return null; const o = {}; for(const k in b) if(b[k] && b[k].pct != null) o[k] = Math.round(b[k].pct * 100) / 100; return o; };
  const ps = m.players || [];
  return {id:m.match_id, start:m.start_time, dur:m.duration, mode:m.game_mode, lobby:m.lobby_type, rw:!!m.radiant_win,
    parsed:ps.some(p => Array.isArray(p.gold_t) && p.gold_t.length > 1),
    ga:m.radiant_gold_adv || [], xa:m.radiant_xp_adv || [],
    players:ps.map(p => ({slot:p.player_slot, rad:p.player_slot < 128, hero:p.hero_id, name:p.personaname || "", acc:p.account_id || null,
      lane:p.lane || 0, lr:p.lane_role || 0, k:p.kills | 0, d:p.deaths | 0, a:p.assists | 0, lh:p.last_hits | 0, dn:p.denies | 0,
      gpm:p.gold_per_min, xpm:p.xp_per_min, nw:p.net_worth, level:p.level, hasKills:Array.isArray(p.kills_log), hd:p.hero_damage, td:p.tower_damage,
      items:[p.item_0, p.item_1, p.item_2, p.item_3, p.item_4, p.item_5], nt:p.item_neutral, rank:p.rank_tier,
      bm:bm(p.benchmarks), g:cut(p.gold_t), x:cut(p.xp_t), lht:cut(p.lh_t), dnt:cut(p.dn_t),
      kl:(p.kills_log || []).filter(e => e.time <= TMAX * 60).map(e => [e.time, e.key])}))};
}
function score(p){
  if(!p.bm) return null;
  const w = p.pos >= 4 ? W_SUP : W_CORE; let s = 0, tw = 0;
  for(const k in w){ const v = p.bm[k]; if(v == null) continue; s += w[k] * (k === "deaths_per_min" ? 1 - v : v); tw += w[k]; }
  return tw ? Math.round(s / tw * 100) / 10 : null;
}
function prep(m){
  if(m._v === 3) return;
  if(!m.fixedPos) [true, false].forEach(rad => {
    const team = m.players.filter(p => p.rad === rad).sort((a, b) => at(b.g, PAIR_T) - at(a.g, PAIR_T));
    const freeC = [1, 2, 3], freeS = [4, 5], restC = [], restS = [];
    const take = (arr, w) => { const i = arr.indexOf(w); if(i < 0) return false; arr.splice(i, 1); return true; };
    team.slice(0, 3).forEach(p => { const w = {1:1, 2:2, 3:3}[p.lr]; if(w && take(freeC, w)) p.pos = w; else restC.push(p); });
    restC.forEach(p => p.pos = freeC.shift());
    team.slice(3).forEach(p => { const w = p.lr === 1 ? 5 : p.lr === 3 ? 4 : null; if(w && take(freeS, w)) p.pos = w; else restS.push(p); });
    restS.forEach(p => p.pos = freeS.shift());
  });
  m.players.forEach(p => p.score = score(p));
  [true, false].forEach(rad => {
    const ps = m.players.filter(p => p.rad === rad && p.score != null).sort((a, b) => b.score - a.score);
    if(ps[0]) ps[0].mvp = rad === m.rw ? "MVP" : "败方MVP";
  });
  m.tkR = m.players.filter(p => p.rad).reduce((s, p) => s + p.k, 0);
  m.tkD = m.players.filter(p => !p.rad).reduce((s, p) => s + p.k, 0);
  m._v = 3;
}
const killsAt = (p, t) => p.kl.filter(e => e[0] <= t * 60).length;
function deathsAt(m, p, t){
  if(p.dl) return p.dl.filter(x => x <= t * 60).length;
  const h = hero(p.hero); if(!h[2]) return null;
  const key = "npc_dota_hero_" + h[2]; let n = 0;
  m.players.forEach(q => { if(q.rad !== p.rad) q.kl.forEach(e => { if(e[1] === key && e[0] <= t * 60) n++; }); });
  return n;
}
const kd = (m, p, t) => { const d = deathsAt(m, p, t); return killsAt(p, t) + " / " + (d == null ? "?" : d); };
