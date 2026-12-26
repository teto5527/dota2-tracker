function detailHtml(r){
  const tabs = [["lane", MU()],["board","计分板"],["curve","曲线"]];
  const cur = tabs.some(([id])=>id===S.dtab[r.id]) ? S.dtab[r.id] : "lane";
  const body = {lane:laneMode() ? laneDetail : posDetail, board:boardDetail, curve:curveDetail}[cur](r);
  return `<div class="dtabs">${tabs.map(t => `<button type="button" data-dtab="${r.id}|${t[0]}" class="${cur === t[0] ? "on" : ""}">${t[1]}</button>`).join("")}
    <span class="sp"></span><span class="mist" style="font-size:12px">来源 · ${({stratz:"STRATZ", replay:"本地录像"})[r.m.src] || "OpenDota"} · #${r.id}</span><a href="https://www.opendota.com/matches/${r.id}" target="_blank" rel="noopener">OpenDota</a><a href="https://stratz.com/matches/${r.id}" target="_blank" rel="noopener">STRATZ</a><button type="button" class="lnk cpy" data-poster="${r.id}">生成海报</button><button type="button" class="lnk cpy" data-copy="${r.id}">${S.copied === r.id ? "已复制" : canShare() ? "分享战报" : "复制战报"}</button></div>${S.T===10?"":`<div class="detail-rates n"><span>正补</span> ${fmt(r.lh)}${S.T===20 && r.an?.me && vLH(r.m,r.an.me,20)!=null?` · 20 分钟 ${fmt(vLH(r.m,r.an.me,20))}`:""} · GPM ${fmt(r.gpm)} · XPM ${fmt(r.xpm)}</div>`}${body}`;
}
function duelSide(r, p, right){
  if(!p) return `<div class="d-side ${right ? "r" : "l"} mist">无人</div>`;
  const who = p.slot === r.slot ? "<b style='color:var(--gilt)'>我</b>" : esc((p.name || "匿名").slice(0, 10));
  return `<div class="d-side ${right ? "r" : "l"}">${hcell(p.hero)}<span class="who">${posB(p.pos)}${who}</span></div>`;
}
function duelMetrics(m,p,T){
  // Never substitute final damage or K/D/A for a missing phase sample.
  if(T!==ALL && m.dur>0 && T*60>m.dur) return {k:null,d:null,a:null,level:null,estimated:false,damage:null};
  const stats=tempoPlayer(m,p,T);
  const damage=T===ALL?p.hd:sampleAt(m,p.hdt,T);
  return {...stats,damage:Number.isFinite(damage)?damage:null};
}
function duelLevelGap(m,p,q,T){
  const a=duelMetrics(m,p,T), b=duelMetrics(m,q,T);
  const gap=difference(a.level,b.level);
  return '<span class="mist">等级</span> <span class="'+(gap==null?"mist":cls(gap))+'">'+
    (gap!=null && (a.estimated || b.estimated)?"≈":"")+sign(gap)+'</span>';
}
function duelStats(r, p, right){
  if(!p) return `<div class="d-stats ${right ? "r" : "l"}"></div>`;
  const T = S.T, m = r.m, stats=duelMetrics(m,p,T);
  const cells = [[fmt(vG(m,p,T)), "经济"], [(stats.level!=null && stats.estimated?"≈":"")+fmt(stats.level), "等级"],
    [[stats.k,stats.d,stats.a].map(fmt).join("/"), "K/D/A"],
    [fmt(stats.damage), "伤害量"]];
  const rating=T===ALL ? `<div class="duel-rating">${scB(p.score)}<small>评分</small></div>` : "";
  return `<div class="d-stats ${right ? "r" : "l"}">${rating}${cells.map(c => `<div><span class="n">${c[0]}</span><small>${c[1]}</small></div>`).join("")}</div>`;
}
function positionGaps(pc,mine){
  const gaps=[1,2,3,4,5].map(k=>pc[k]?.diff);
  const max=Math.max(1,...gaps.filter(Number.isFinite).map(Math.abs));
  return `<div class="position-gaps" role="group" aria-label="经济差">${gaps.map((gap,i)=>{
    const known=Number.isFinite(gap), width=known?50*Math.abs(gap)/max:0;
    return `<div class="gap-role${mine===i+1?" mine":""}">
      <span>${i+1}号位</span><b class="n ${known?cls(gap):"mist"}">${known?kf(gap):"—"}</b>
      <i aria-hidden="true" style="--width:${width}%;--edge:${gap<0?50:50-width}%"></i>
    </div>`;
  }).join("")}</div>`;
}
function posDetail(r){
  const an = r.an, T = S.T;
  let h = `<section class="lane role-matchups${T===ALL?" rated":""}"><header><b>五个位置对位</b><span class="mist">${tl(T)}经济差</span></header>
    ${positionGaps(an.pc,an.me.pos)}`;
  for(let k = 1; k <= 5; k++){
    const c = an.pc[k], p = c.a, q = c.b;
    const mid = p && q ? `<div class="d-mid">${vPill(c.verdict)}${tug(c.pct, .4)}<span class="n"><span class="mist">经济</span> <span class="${cls(Math.round(c.diff))}">${sign(c.diff)}</span>　${duelLevelGap(r.m,p,q,T)}</span></div>` : '<div class="d-mid mist">—</div>';
    h += `<div class="duel${p && p.slot === r.slot ? " me" : ""}">${duelSide(r, p)}${duelStats(r, p)}${mid}${duelStats(r, q, true)}${duelSide(r, q, true)}</div>`;
  }
  return h + "</section>";
}
function laneDetail(r){
  const an = r.an, T = S.T;
  let h = `<div class="ld"><div class="ld-map">${matchMap(r, true)}<p>${T} 分钟经济差</p></div><div>`;
  ROLES.forEach(k => {
    const L = LANES.find(l => l.id === LANE_OF(k, r.rad)), c = an.lanes[L.id];
    const gpL = an.me.lane === L.id ? myGap(r,T) : null;
    h += `<section class="lane${gpL ? " has-gap" : ""}"><header><b>${ROLE_CN[k]}</b><span class="mist">${L.name}</span>${vPill(c.verdict)}<span class="sp"></span>` +
      (c.verdict ? `<span>经济 <span class="n ${cls(Math.round(c.diff))}">${sign(c.diff)}</span></span><span>经验 <span class="n ${cls(Math.round(c.xdiff))}">${sign(c.xdiff)}</span></span>${c.perHead ? `<span class="mist">${c.A.length} 打 ${c.B.length}，按人均算</span>` : ""}` : "") + "</header>";
    if(c.verdict) h += tug(c.pct, .4, "lg", "这一路的经济领先比例");
    if(gpL) h += `<p class="gapd"><b>${gpL.perHead?"人均经济差":"经济差"}</b>${esc(gapText(gpL))}</p>`;
    c.pairs.forEach(([p, q, extra]) => {
      const left=p && vG(r.m,p,T), right=q && vG(r.m,q,T);
      const dg=difference(left,right);
      const mid = p && q ? `<div class="d-mid">${tug(rel(left,right), .4)}<span class="n"><span class="mist">经济</span> <span class="${cls(dg)}">${sign(dg)}</span>　${duelLevelGap(r.m,p,q,T)}</span>${extra ? `<span class="mist" style="font-size:11px">和 ${esc(hname(p.hero))} 比</span>` : ""}</div>` : '<div class="d-mid mist">—</div>';
      h += `<div class="duel${p && p.slot === r.slot && !extra ? " me" : ""}">${extra ? '<div class="d-extra">多出的对手</div>' : duelSide(r, p) + duelStats(r, p)}${mid}${duelStats(r, q, true)}${duelSide(r, q, true)}</div>`;
    });
    h += "</section>";
  });
  const others = r.m.players.filter(p => ![1, 2, 3].includes(p.lane));
  if(others.length) h += `<p class="roam">在野区或游走、没有算进三路的：${others.map(p => `${p.rad === r.rad ? "我方" : "对方"}${esc(hname(p.hero))}（${T} 分钟经济 ${fmt(vG(r.m,p,T))}）`).join("，")}</p>`;
  return h + "</div></div>";
}
function boardDetail(r){
  const m = r.m; let h = '<div class="board">';
  [r.rad, !r.rad].forEach(rad => {
    const ps = m.players.filter(p => p.rad === rad).sort((a, b) => (a.pos || 9) - (b.pos || 9)), tk = rad ? m.tkR : m.tkD;
    h += `<h4>${rad === r.rad ? "我方" : "对方"}${sideB(rad)}${m.winnerKnown===false?"":rad === m.rw ? '<span class="up">胜利</span>' : '<span class="down">战败</span>'}<span class="mist" style="font-weight:400">击杀 ${tk}</span></h4>`;
    h += table("b" + (rad ? "r" : "d"), [
      {k:"h", l:"英雄", f:p => `${hcell(p.hero)}<div style="font-size:11.5px;margin-top:3px;display:flex;gap:6px;align-items:center">${m.parsed?posB(p.pos):""}<span class="mist">${p.slot === r.slot ? "我" : esc((p.name || "匿名").slice(0, 14))}</span>${p.rank ? rankHtml(p.rank) : ""}</div>`},
      {k:"kda", l:"击杀 / 死亡 / 助攻", num:1, f:p => `${p.k} / <span class="down">${p.d}</span> / ${p.a}`},
      {k:"kp", l:"参战", num:1, f:p => tk ? Math.min(100, Math.round((p.k + p.a) / tk * 100)) + "%" : "—"},
      {k:"lh", l:"正 / 反补", num:1, f:p => `${p.lh} / ${p.dn}`},
      {k:"gx", l:"GPM / XPM", num:1, f:p => `${fmt(p.gpm)} / ${fmt(p.xpm)}`},
      {k:"nw", l:"身价", num:1, f:p => fmt(p.nw)},
      {k:"hd", l:"英雄伤害", num:1, f:p => fmt(p.hd)},
      {k:"td", l:"建筑伤害", num:1, f:p => fmt(p.td)},
      {k:"it", l:"装备", f:p => `<div class="itd">${(p.items || []).map(i => iimg(i)).join("")}${p.nt ? iimg(p.nt, true) : ""}</div>`},
      {k:"sc", l:"评分", num:1, f:p => `${scB(p.score)}${p.mvp ? `<div><span class="mvp">${p.mvp}</span></div>` : ""}`}], ps, p => p.slot === r.slot ? ' class="me"' : "");
  });
  return h + "</div>";
}
/* 只出现 1 次的英雄默认收起，至少有 3 行多场数据时才收 */
function onceRows(key, data){
  const multi = data.filter(d => d.n >= 2), once = data.length - multi.length;
  if(multi.length < 3 || !once || (S.once && S.once[key])) return {rows:data, btn:once && multi.length >= 3 ? `<button type="button" class="lnk oncebtn" data-once="${key}">收起只出现 1 次的</button>` : ""};
  return {rows:multi, btn:`<button type="button" class="lnk oncebtn" data-once="${key}">再显示 ${once} 个只出现 1 次的</button>`};
}
