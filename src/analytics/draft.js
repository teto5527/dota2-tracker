/* ---------- 选人助手：点对面亮出的英雄，按你自己的 10 分钟对线记录给建议 ---------- */
const DRAFT_MAX = 5;
function allHeroIds(){ const ids = new Set(Object.keys(HEROES).concat(Object.keys(EXTRA))); return [...ids].map(Number).filter(id => hero(id)[0]); }
function heroMatch(id, q){
  const h = hero(id), cn = h[0] || "", en = (h[1] || "").toLowerCase(), sh = (h[2] || "").toLowerCase().replace(/_/g, " ");
  const ini = en.split(/[^a-z]+/).filter(Boolean).map(w => w[0]).join("");
  return cn.includes(q) || en.includes(q) || sh.includes(q) || (q.length >= 2 && ini === q) || en.replace(/[^a-z]/g, "").startsWith(q);
}
/* 统计：每一场里我那一路 10 分钟的对线对手、对面每个英雄在我方哪一路 */
function draftData(){
  const P = S.rows.filter(r => r.m && r.an && r.an.me);
  const games = P.map(r => { const me = r.an.me, c = me.lane >= 1 && me.lane <= 3 ? laneCompare(r.m, r.rad, me.lane, 10) : null;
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
function draftSearchHtml(q){
  q = (q || "").trim().toLowerCase(); if(!q) return "";
  const picked = new Set(S.draft), list = allHeroIds().filter(id => !picked.has(id) && heroMatch(id, q)).slice(0, 12);
  return list.length ? list.map(id => `<button type="button" class="dh" data-dpick="${id}">${himg(id)}<span>${esc(hname(id))}</span></button>`).join("") : '<p class="mist">没有找到这个英雄</p>';
}
function draftHtml(){
  S.draft = S.draft || load(K.draft, []);
  const D = draftData();
  if(D.P.length < 5) return '<div class="empty">选人助手要用你自己的对线记录，至少需要 5 场有详细数据的比赛。</div>';
  const picked = S.draft.filter(id => hero(id)[0]);
  const freq = new Map(); D.games.forEach(g => g.enemies.forEach(p => freq.set(p.hero, (freq.get(p.hero) || 0) + 1)));
  const quick = [...freq].filter(([id]) => !picked.includes(id)).sort((a, b) => b[1] - a[1]).slice(0, 16).map(([id]) => id);
  let h = `<section class="pane draft"><header class="ph"><h3>选人助手</h3><span class="aside">按你 ${D.P.length} 场比赛的 10 分钟对线</span></header>
    <div class="dk-sel">${picked.map(id => `<span class="dchip">${himg(id)}<b>${esc(hname(id))}</b><button type="button" data-drm="${id}" aria-label="移除 ${esc(hname(id))}">×</button></span>`).join("")}
      ${picked.length < DRAFT_MAX ? `<span class="dk-in"><input id="dsearch" type="search" placeholder="${picked.length ? "继续添加对面英雄" : "对面亮出了谁？搜英雄名"}" autocomplete="off" aria-label="搜索对面英雄"></span>` : ""}
      ${picked.length ? '<button type="button" class="lnk" data-dclear="1">清空</button>' : ""}</div>
    <div id="dres" class="dres" role="listbox"></div>`;
  // 常遇到的英雄：还没选时放在搜索框下面；选了之后挪到建议后面，建议先出现
  const quickH = picked.length < DRAFT_MAX ? `<div class="dk-quick"><span class="mist">${picked.length ? "继续添加" : "你常遇到的"}</span><div class="dgrid">${quick.slice(0, picked.length ? 12 : 16).map(id => `<button type="button" class="dh" data-dpick="${id}">${himg(id)}<span>${esc(hname(id))}</span></button>`).join("")}</div></div>` : "";
  if(!picked.length) return h + quickH + "</section>";
  h += "</section>";
  const X = picked.map(id => draftHero(D, id)), adv = draftAdvice(D, X);
  // 建议
  const lines = [];
  if(adv.best){ const b = adv.best;
    lines.push({t:"good", s:`走${ROLE_CN[b.k]}`, d:`你走这路 ${b.n} 场，对线占优 ${Math.round(b.good / b.n * 100)}%${b.threats.length ? `。对面的 ${b.threats.map(o => esc(hname(o.x.h))).join("、")} 也常在这路，对上要小心` : "，对面亮出的英雄里没有你在这路吃过亏的"}`}); }
  X.filter(x => x.ln >= 2 && smooth(x.good, x.ln) < .4).sort((a, b) => smooth(a.good, a.ln) - smooth(b.good, b.ln)).slice(0, 2).forEach(x =>
    lines.push({t:"bad", s:`避开 ${esc(hname(x.h))}`, d:`你和他对线 ${x.ln} 次，只占优 ${x.good} 次，平均${x.dg < 0 ? "落后" : "领先"} ${fmt(Math.abs(x.dg || 0))} 经济${x.where ? `；他常在你的${ROLE_CN[x.where]}` : ""}`}));
  X.filter(x => x.ln >= 2 && smooth(x.good, x.ln) > .6).slice(0, 2).forEach(x =>
    lines.push({t:"good", s:`可以和 ${esc(hname(x.h))} 对线`, d:`你对他 ${x.ln} 次对线占优 ${x.good} 次${x.where ? `，他常在你的${ROLE_CN[x.where]}` : ""}`}));
  if(adv.worst && adv.worst !== adv.best && adv.worst.threats.length) lines.push({t:"bad", s:`少走${ROLE_CN[adv.worst.k]}`, d:`对面的 ${adv.worst.threats.map(o => esc(hname(o.x.h))).join("、")} 常在这一路，你对他们的对线记录不好`});
  if(!lines.length) lines.push({t:"", s:"样本还不够", d:"你和这些英雄对线的场次太少，先按你最拿手的路来"});
  // 拿手英雄：优先推荐路上的
  const mine = [...groupBy(D.games.filter(g => g.c && g.c.verdict && (!adv.best || g.role === adv.best.k)), g => g.r.hero)].map(([id, gs]) => ({id, n:gs.length, good:gs.filter(g => GOODV(g.c.verdict)).length, w:gs.filter(g => g.r.win).length}))
    .filter(o => o.n >= 2).sort((a, b) => smooth(b.good, b.n) - smooth(a.good, a.n)).slice(0, 3);
  h += `<section class="pane"><header class="ph"><h3>建议</h3><span class="aside">${picked.length} 个对面英雄</span></header>
    <div class="dadv">${lines.map(o => `<div class="ins-i ${o.t}"><b class="ins-h"><span>${o.s}</span></b><p>${o.d}</p></div>`).join("")}</div>
    ${mine.length ? `<div class="dmine"><span class="mist">${adv.best ? ROLE_CN[adv.best.k] + "上" : ""}你最稳的英雄</span>${mine.map(o => `<span class="dchip">${himg(o.id)}<b>${esc(hname(o.id))}</b><small>${o.n} 场，占优 ${Math.round(o.good / o.n * 100)}%</small></span>`).join("")}</div>` : ""}</section>`;
  h += `<section class="pane"><header class="ph"><h3>你对这些英雄</h3><span class="aside">10 分钟</span></header>${table("draft", [
    {k:"h", l:"英雄", f:x => hcell(x.h), v:x => hname(x.h)},
    {k:"n", l:"遇到", num:1, f:x => x.n, v:x => x.n},
    {k:"w", l:"胜率", num:1, f:x => wr(x.w, x.n), v:x => x.n ? x.w / x.n : null},
    {k:"ln", l:"和他对线", num:1, f:x => x.ln || '<span class="mist">0</span>', v:x => x.ln},
    {k:"lg", l:"对线占优", num:1, f:x => x.ln ? pct100(x.good / x.ln) : '<span class="mist">—</span>', v:x => x.ln ? x.good / x.ln : null},
    {k:"dg", l:"对线经济差", num:1, f:x => x.ln ? dv(x.dg) + mini(x.dg, 1500) : '<span class="mist">—</span>', v:x => x.dg},
    {k:"wh", l:"他常在你的", f:x => x.where ? `${ROLE_CN[x.where]} <span class="mist">${x.whereN}/${x.n}</span>` : '<span class="mist">—</span>'}], X)}</section>`;
  if(quickH) h += `<section class="pane">${quickH}</section>`;
  return h;
}
/* 队友 */
function peersHtml(){
  if(S.peers == null) return '<div class="empty">正在读取队友数据…</div>';
  const data = S.peers.filter(p => p.with_games > 0).slice(0, 60);
  if(!data.length) return '<div class="empty">没有找到一起玩过的玩家</div>';
  if(!S.sort.peers) data.sort((a, b) => b.with_games - a.with_games);
  return `<section class="pane"><header class="ph"><h3>常一起玩的人</h3><span class="aside">生涯数据</span></header>${table("peers", [
    {k:"n", l:"玩家", f:p => `<span class="hero">${p.avatar ? `<img class="hi" style="width:26px;height:26px;border-radius:5px" src="${esc(p.avatar)}" alt="" ${HIDE}>` : '<span class="hi" style="width:26px;height:26px;border-radius:5px"></span>'}${esc(p.personaname || "匿名")}</span>`, v:p => (p.personaname || "").toLowerCase()},
    {k:"wg", l:"一起玩", num:1, f:p => p.with_games, v:p => p.with_games},
    {k:"ww", l:"一起的胜率", num:1, f:p => wr(p.with_win, p.with_games), v:p => p.with_win / p.with_games},
    {k:"ag", l:"当对手", num:1, f:p => p.against_games || 0, v:p => p.against_games},
    {k:"aw", l:"当对手时我的胜率", num:1, f:p => p.against_games ? wr(p.against_win, p.against_games) : '<span class="mist">—</span>', v:p => p.against_games ? p.against_win / p.against_games : null},
    {k:"gpm", l:"一起时的 GPM", num:1, f:p => p.with_gpm_sum && p.with_games ? fmt(p.with_gpm_sum / p.with_games) : "—", v:p => p.with_games ? p.with_gpm_sum / p.with_games : null},
    {k:"l", l:"最近一起", num:1, f:p => p.last_played ? `<span class="mist">${ago(p.last_played)}</span>` : "—", v:p => p.last_played},
    {k:"go", l:"", f:p => `<button type="button" class="lnk" data-acc="${p.account_id}">查看他的战绩</button>`}], data)}</section>`;
}
