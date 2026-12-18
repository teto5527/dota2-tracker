function analyse(r){
  const m = r.m; if(!m || !m.parsed) return null;
  prep(m);
  const T = S.T, me = m.players.find(p => p.slot === r.slot) || (S.acc && m.players.find(p => p.acc && String(p.acc) === String(S.acc))); if(!me) return null;
  const lanes = {}; LANES.forEach(L => lanes[L.id] = laneCompare(m, r.rad, L.id, Math.min(T, TMAX)));
  const pc = posCompare(m, r.rad, T), myL = lanes[me.lane] || null;
  let opp = null, u = null;
  if(laneMode()){ if(myL){ const pr = myL.pairs.find(x => x[0] === me && !x[2]); opp = pr ? pr[1] : null; } u = myL && myL.verdict ? myL : null; }
  else { const c = me.pos ? pc[me.pos] : null; opp = c ? c.b : null; u = c && c.verdict ? c : null; }
  const teamTotal = (metric, rad) => {
    const values = m.players.filter(p => p.rad === rad).map(p => metric(m, p, T));
    return !values.length || values.includes(null) ? null : values.reduce((a,b) => a + b, 0);
  };
  const teamGap = metric => difference(teamTotal(metric, r.rad), teamTotal(metric, !r.rad));
  const opponentGap = metric => opp ? difference(metric(m, me, T), metric(m, opp, T)) : null;
  const tk = r.rad ? m.tkR : m.tkD;
  return {me, opp, lanes, pc, myL, u, v:u ? u.verdict : null, pos:me.pos, score:me.score, mvp:me.mvp,
    teamG:teamGap(vG), teamX:teamGap(vX),
    oppG:opponentGap(vG), oppX:opponentGap(vX),
    kp:tk ? Math.min(1, (me.k + me.a) / tk) : null};
}
function rowFrom(x){
  const rad = x.player_slot < 128;
  return {id:x.match_id, slot:x.player_slot, rad, hero:x.hero_id, win:rad === !!x.radiant_win, k:x.kills | 0, d:x.deaths | 0, a:x.assists | 0,
    start:x.start_time, dur:x.duration | 0, mode:x.game_mode, lobby:x.lobby_type, gpm:x.gold_per_min, xpm:x.xp_per_min, lh:x.last_hits, dn:x.denies,
    hd:x.hero_damage, td:x.tower_damage, items:[x.item_0, x.item_1, x.item_2, x.item_3, x.item_4, x.item_5], party:x.party_size,
    parsed:x.version === undefined ? undefined : x.version != null, m:cache[x.match_id] || null};
}
