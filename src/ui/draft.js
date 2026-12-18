function allHeroIds(){ const ids = new Set(Object.keys(HEROES).concat(Object.keys(EXTRA))); return [...ids].map(Number).filter(id => hero(id)[0]); }
function heroMatch(id, q){
  const h = hero(id), cn = h[0] || "", en = (h[1] || "").toLowerCase(), sh = (h[2] || "").toLowerCase().replace(/_/g, " ");
  const ini = en.split(/[^a-z]+/).filter(Boolean).map(w => w[0]).join("");
  return cn.includes(q) || en.includes(q) || sh.includes(q) || (q.length >= 2 && ini === q) || en.replace(/[^a-z]/g, "").startsWith(q);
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
