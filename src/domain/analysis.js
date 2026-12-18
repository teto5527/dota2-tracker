function analyseMatch(r, {minute:T, accountId, rules}){
  const m = r.m; if(!m || !m.parsed) return null;
  const me = m.players.find(p => p.slot === r.slot) || (accountId && m.players.find(p => p.acc && String(p.acc) === String(accountId))); if(!me) return null;
  const lanes = {}; [1,2,3].forEach(id => lanes[id] = compareLane(m, r.rad, id, Math.min(T, TMAX), rules));
  const pc = comparePositions(m, r.rad, T, rules), myL = lanes[me.lane] || null;
  let opp = null, u = null;
  if(T === 10){ if(myL){ const pr = myL.pairs.find(x => x[0] === me && !x[2]); opp = pr ? pr[1] : null; } u = myL && myL.verdict ? myL : null; }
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
