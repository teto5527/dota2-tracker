/* ---------- 选人助手：点对面亮出的英雄，按你自己的 10 分钟对线记录给建议 ---------- */
const DRAFT_MAX = 5;
/* 统计：每一场里我那一路 10 分钟的对线对手、对面每个英雄在我方哪一路 */
function buildDraftData(rows,rules){
  const P = rows.filter(r => r.m && r.an && r.an.me);
  const games = P.map(r => { const me = r.an.me, c = me.lane >= 1 && me.lane <= 3 ? compareLane(r.m, r.rad, me.lane, 10, rules) : null;
    return {r, me, c, role:me.lane >= 1 && me.lane <= 3 ? roleKey(me.lane, r.rad) : null, enemies:r.m.players.filter(p => p.rad !== r.rad)}; });
  return {P, games};
}
function draftHero(D, h){
  const E = D.games.filter(g => g.enemies.some(p => p.hero === h));
  const L = D.games.filter(g => g.c && g.c.verdict && g.c.B.some(p => p.hero === h));
  const where = {}; E.forEach(g => { const p = g.enemies.find(p => p.hero === h); if(p && p.lane >= 1 && p.lane <= 3){ const k = roleKey(p.lane, g.r.rad); where[k] = (where[k] || 0) + 1; } });
  const wk = Object.keys(where).sort((a, b) => where[b] - where[a])[0];
  const good = L.filter(g => GOODV(g.c.verdict)).length, badN = L.filter(g => BADV(g.c.verdict)).length;
  const dg = avg(L.map(g => g.c.diff));   // 整路的经济差，和「对线占优」用同一口径
  return {h, n:E.length, w:E.filter(g => g.r.win).length, ln:L.length, good, bad:badN, dg, where:wk || null, whereN:wk ? where[wk] : 0,
    lanes:ROLES.map(k => { const lk = L.filter(g => g.role === k); return {k, n:lk.length, good:lk.filter(g => GOODV(g.c.verdict)).length}; })};
}
const smooth = (good, n) => (good + 1.5) / (n + 3);   // 样本少时往 50% 靠
function draftAdvice(D, picks){
  const base = ROLES.map(k => { const gs = D.games.filter(g => g.role === k && g.c && g.c.verdict); const good = gs.filter(g => GOODV(g.c.verdict)).length; return {k, n:gs.length, good, s:smooth(good, gs.length), threats:[]}; });
  picks.forEach(x => { if(!x.where || x.whereN < 2 || x.whereN < x.n * .4) return; const b = base.find(o => o.k === x.where);
    if(x.ln){ const t = .5 - smooth(x.good, x.ln); if(t > 0) b.threats.push({x, t}); b.s -= t * Math.min(1, x.ln / 3); } });
  const ok = base.filter(o => o.n >= 2).sort((a, b) => b.s - a.s);
  return {base, best:ok[0] || null, worst:ok.length > 1 ? ok[ok.length - 1] : null};
}
