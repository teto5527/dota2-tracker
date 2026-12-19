function kdEvents(m, p, limit = TMAX){
  const mine = "npc_dota_hero_" + hero(p.hero)[2], from = [];
  m.players.forEach(q => { if(q.rad !== p.rad) (q.kl || []).forEach(e => { if(hero(p.hero)[2] && e[1] === mine) from.push({t:e[0], by:q.hero}); }); });
  const kills = (p.kl || []).map(([t, v]) => ({t, v:v ? heroByKey(v) : null}));
  const deaths = p.dl ? p.dl.map(t => { const f = from.find(x => Math.abs(x.t - t) <= 2); return {t, by:f ? f.by : null}; }) : from;
  const visible = events => events.filter(e=>e.t<=limit*60).sort((a,b)=>a.t-b.t);
  return {kills:visible(kills),deaths:visible(deaths)};
}
const mss = t => Math.floor(t / 60) + "′" + String(Math.floor(t % 60)).padStart(2, "0") + "″";
function kdTimeline(rows, n){
  const x = t => (Math.min(t / 60, n) / n * 100).toFixed(2) + "%";
  const ring = (a, b) => a && a === b ? " ring" : "";
  let h = '<div class="kdt" role="img" aria-label="前 ' + n + ' 分钟击杀和阵亡时间轴">';
  rows.forEach(rw => {
    const good = rw.mine ? "g" : "b", badc = rw.mine ? "b" : "g", nm = rw.mine ? "我" : "对位";
    h += `<div class="kr${rw.mine ? " me" : ""}"><span class="kl">${rw.label}</span><div class="kt">`;
    for(let t = 0; t <= n; t += 5) h += `<s style="left:${x(t * 60)}"></s>`;
    if(S.T !== ALL && S.T <= n) h += `<s class="now" style="left:${x(S.T * 60)}"></s>`;
    const mk = (c, t, tip) => `<i class="${c}" style="left:${x(t)}" title="${tip}" data-tip="${tip}"></i>`;
    rw.ev.deaths.forEach(e => h += mk(`kx ${badc}${ring(e.by, rw.vs)}`, e.t, `${mss(e.t)} ${nm}阵亡${e.by ? "，被" + esc(hname(e.by)) + "击杀" : ""}`));
    rw.ev.kills.forEach(e => h += mk(`kd ${good}${ring(e.v, rw.vs)}`, e.t, `${mss(e.t)} ${nm}击杀${e.v ? " " + esc(hname(e.v)) : ""}`));
    if(!rw.ev.kills.length && !rw.ev.deaths.length) h += '<em>没有击杀和阵亡</em>';
    h += "</div></div>";
  });
  h += '<div class="kr ax"><span class="kl"></span><div class="kt">';
  for(let t = 0; t <= n; t += 5) h += `<b style="left:${x(t * 60)}">${t}′</b>`;
  return h + `</div></div></div><div class="kkey"><span><i class="kd g"></i>击杀</span><span><i class="kx b"></i>阵亡</span><span><i class="kd g ring"></i>击杀对位或被对位击杀</span><span class="kcap"></span></div>`;
}
function duoCurves(r){
  const m = r.m, me = r.an.me, op = r.an.opp;
  const who = laneMode() ? "对线对手" : "同位置对手";
  if(!op) return `<div class="duo"><h4>我和对位</h4><p class="mist">这场比赛找不到${who}，可能是对方这一路没人。</p></div>`;
  const n = Math.min(TMAX, Math.min(me.g.length, op.g.length) - 1);
  if(n < 2) return "";
  const gd = [], xd = [], ld = [];
  for(let t=0;t<=n;t++){
    gd.push(difference(vG(m,me,t),vG(m,op,t)));
    xd.push(difference(vX(m,me,t),vX(m,op,t)));
    ld.push(difference(vLH(m,me,t),vLH(m,op,t)));
  }
  const hasLH = ld.some(v => v != null) && me.lht.length > 1 && op.lht.length > 1;
  let hi = 0, lo = 0; gd.forEach((v, t) => { if(v > gd[hi]) hi = t; if(v < gd[lo]) lo = t; });
  const eM = kdEvents(m, me, n), eO = kdEvents(m, op, n);
  const iKill = eM.kills.filter(e => e.v === op.hero).length, iDie = eM.deaths.filter(e => e.by === op.hero).length;
  const parts = [];
  if(gd[hi] > 0) parts.push(`经济最多领先 <b class="up n">${sign(gd[hi])}</b>（${hi}′）`);
  if(gd[lo] < 0) parts.push(`最多落后 <b class="down n">${sign(gd[lo])}</b>（${lo}′）`);
  const kdLine = m.src === "stratz" ? "" : `我击杀对位 <b class="n">${iKill}</b> 次，被对位击杀 <b class="n">${iDie}</b> 次`;
  return `<div class="duo">
    <div class="duo-h"><h4>我 ${esc(hname(me.hero))} 对 ${posB(op.pos)} ${esc(hname(op.hero))}</h4><span class="mist">前 ${n} 分钟，向上为我领先</span></div>
    ${parts.length || kdLine ? `<p class="duo-sum">${parts.join("，")}${parts.length && kdLine ? "；" : ""}${kdLine}。</p>` : ""}
    <div class="dgrid">
      <div>${lineSvg([{n:"经济差", c:"#dcaa4a", d:gd}, {n:"经验差", c:"#7cb6f2", d:xd}], {v:S.T === ALL ? null : S.T, label:"我和对位的经济差、经验差", H:180})}</div>
      <div>${hasLH ? lineSvg([{n:"正补差", c:"#e9e4d6", d:ld}], {fill:1, min:8, v:S.T === ALL ? null : S.T, label:"我和对位的正补差", H:180, note:"正补差，我减对位"}) : '<p class="mist">这场比赛没有每分钟正补数据。</p>'}</div>
    </div>
    ${kdTimeline([{label:"我", mine:1, ev:eM, vs:op.hero}, {label:"对位", ev:eO, vs:me.hero}], n)}
  </div>`;
}
/* 整场经济优势里变化最大的一段（赢的比赛找涨得最多的，输的比赛找跌得最多的），长度 4 到 8 分钟 */
function teamPerspective(values,radiant){
  return values.map(v=>Number.isFinite(v) ? (radiant?v:-v) : null);
}
function keySwing(adv, win){
  const n = adv.length - 1; if(n < 8) return null;
  let best = null;
  for(let w = 4; w <= 8; w++) for(let a = 0; a + w <= n; a++){
    if(!adv.slice(a,a+w+1).every(Number.isFinite)) continue;
    const d = (adv[a + w] - adv[a]) * (win ? 1 : -1); if(d > 0 && (!best || d > best.d * (1 + (w - best.w) * .06))) best = {a, b:a + w, w, d}; }
  if(!best || best.d < 1500) return null;
  let flips = 0; for(let t = 1; t <= n; t++) if(Math.sign(adv[t]) && Math.sign(adv[t - 1]) && Math.sign(adv[t]) !== Math.sign(adv[t - 1])) flips++;
  return {a:best.a, b:best.b, va:adv[best.a], vb:adv[best.b], flips};
}
function curveDetail(r){
  const m = r.m, cols = LANECOL;
  const n = Math.max(0,Math.min(TMAX, Math.max(...m.players.map(p => p.g.length)) - 1));
  const laneS = f => ROLES.map(k => { const id = LANE_OF(k, r.rad), d = []; for(let t = 0; t <= n; t++){ const c = laneCompare(m, r.rad, id, t); d.push(f === "g" ? c.diff : c.xdiff); } return {n:ROLE_CN[k], c:cols[k], d}; });
  const swing = m.winnerKnown===false ? null : keySwing(teamPerspective(m.ga,r.rad), r.win);
  const tl = (arr, nm, band) => arr.length ? lineSvg([{n:nm, c:"#e9e4d6", d:teamPerspective(arr,r.rad)}], {fill:1, label:"全队" + nm + "优势", v:S.T === ALL ? null : S.T, band}) : '<p class="mist">没有数据</p>';
  const swingP = swing ? `<p class="swing ${r.win ? "w" : "l"}"><b>第 ${swing.a}–${swing.b} 分钟</b>全队经济 ${sign(swing.va)} → ${sign(swing.vb)}，变化 ${sign(swing.vb - swing.va)}</p>` : "";
  return duoCurves(r) + ghostBlock(r) + `<div class="dgrid">
    <div><h4>全队经济优势，整场</h4>${tl(m.ga, "经济", swing ? [swing.a, swing.b, r.win ? "#57c99f" : "#e5654e"] : null)}${swingP}</div><div><h4>全队经验优势，整场</h4>${tl(m.xa, "经验")}</div>
    <div><h4>三路经济差，前 ${n} 分钟</h4>${lineSvg(laneS("g"), {v:S.T === ALL ? null : S.T, label:"三路经济差", note:"上方为我方领先"})}</div>
    <div><h4>三路经验差，前 ${n} 分钟</h4>${lineSvg(laneS("x"), {v:S.T === ALL ? null : S.T, label:"三路经验差", note:"金色虚线为所选时间点"})}</div></div>`;
}
function perfDetail(r){
  const me = r.an.me, op = r.an.opp;
  if(!me.bm) return `<p class="mist">这场比赛没有同英雄百分位数据，所以没有表现评分。</p>`;
  const ob = op && op.bm;
  // 每一行谁更高谁的条就上色：我高为绿、对位高为红，较低的一方为灰；相差不到 5 视为持平
  const val = (v, inv) => v == null ? null : inv ? 1 - v : v;
  const bar = (v, inv, side, other) => { if(v == null) return `<div class="fbar ${side}"><span class="tr"></span><span class="n mist">—</span></div>`; const x = val(v, inv), o = val(other, inv);
    const st = o == null ? (x >= .5 ? (side === "l" ? "lead" : "lose") : "trail") : x - o >= .05 ? (side === "l" ? "lead" : "lose") : o - x >= .05 ? "trail" : "even";
    return `<div class="fbar ${side} ${st}"><span class="tr"><i style="width:${(x * 100).toFixed(1)}%"></i></span><span class="n">${Math.round(x * 100)}</span></div>`; };
  return `<p class="fly-note">同英雄百分位，越高越好　评分：我 ${scB(me.score)}${op ? `　对位 ${scB(op.score)}` : ""}</p>
    <div class="fly"><div class="fr fh"><div class="h l">我 ${esc(hname(me.hero))}</div><div class="c"></div><div class="h r">${ob ? "对位 " + esc(hname(op.hero)) : '<span class="mist">没有对位数据</span>'}</div></div>
    ${BM.map(([k, l]) => { const inv = k === "deaths_per_min", a = val(me.bm[k], inv), b = ob ? val(op.bm[k], inv) : null, d = a != null && b != null ? Math.round((a - b) * 100) : null;
      return `<div class="fr">${bar(me.bm[k], inv, "l", ob ? op.bm[k] : null)}<div class="c">${l.replace("（少为好）", "少")}${d != null && Math.abs(d) >= 5 ? `<small class="${d > 0 ? "up" : "down"}">${d > 0 ? "我高 " + d : "对位高 " + (-d)}</small>` : d != null ? '<small class="mist">持平</small>' : ""}</div>${ob ? bar(op.bm[k], inv, "r", me.bm[k]) : "<div></div>"}</div>`; }).join("")}</div>
    <p class="fly-key"><span><i class="k-lead"></i>我更高</span><span><i class="k-lose"></i>对位更高</span><span><i class="k-trail"></i>较低的一方</span></p>`;
}

/* 英雄 */
