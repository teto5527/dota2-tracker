function recordRow(A, F){
  const T = S.T, P = A.P;
  const bmAvg = k => avg(P.filter(r => r.an.me.bm).map(r => { const v = r.an.me.bm[k]; return v == null ? null : k === "deaths_per_min" ? 1 - v : v; }));
  const radar = [{l:"发育", v:avg([bmAvg("gold_per_min"), bmAvg("last_hits_per_min")])}, {l:"经验", v:bmAvg("xp_per_min")}, {l:"击杀", v:bmAvg("kills_per_min")},
    {l:"生存", v:bmAvg("deaths_per_min")}, {l:"助攻", v:bmAvg("assists_per_min")}, {l:"输出", v:bmAvg("hero_damage_per_min")}, {l:"推进", v:bmAvg("tower_damage")}];
  const top = [...groupBy(F, r => r.hero)].sort((a, b) => b[1].length - a[1].length).slice(0, 7);
  const posG = groupBy(P, r => r.an.pos);
  const groups = [[MU() + "占优", r => GOODV(r.an.v)], [MU() + "均势", r => r.an.v === "draw"], [MU() + "落后", r => BADV(r.an.v)]];
  let h = `<div class="g3">
  <section class="pane"><header class="ph"><h3>战绩</h3><span class="aside">${A.n} 场</span></header><div class="rec">${donut(A.w / A.n)}<div><div class="kda n">${fmt1(A.k)}<span class="mist"> / </span><span class="d">${fmt1(A.d)}</span><span class="mist"> / </span>${fmt1(A.a)}</div><div class="cap">场均击杀、死亡、助攻</div><div class="cap">${A.w} 胜 ${A.n - A.w} 负</div></div></div>
    <div class="rec-f"><span>KDA</span><b class="${A.kda >= 3 ? "up" : A.kda < 2 ? "down" : ""}">${A.kda.toFixed(2)}</b><span>参战率</span><b>${pct100(A.kp)}</b><span>GPM / XPM</span><b>${fmt(A.gpm)} / ${fmt(A.xpm)}</b><span>${tl(T)}正补</span><b>${fmt(A.lhT)}</b><span>表现评分</span><b>${A.score == null ? "—" : A.score.toFixed(1)}</b></div></section>
  <section class="pane"><header class="ph"><h3>能力${metricHelp("radar","能力图说明","每一项都与使用同一英雄的玩家比较。虚线代表第 50 百分位，越靠外表示相对表现越好。")}</h3><span class="aside">同英雄百分位</span></header>${P.some(r => r.an.me.bm) ? radarSvg(radar) : '<p class="mist">需要已解析的比赛</p>'}</section>
  <section class="pane"><header class="ph"><h3>${MU()}和胜负</h3><span class="aside">${tl(T)}</span></header>${stackBar(A.vc, 1)}${vKey(A.vc)}
    <div style="margin-top:14px"><div class="wl wl-h"><span></span><span></span><span>胜率</span></div>${groups.map(([l, fn]) => { const rs = A.lanes.filter(fn), w = rs.filter(r => r.win).length;
      return `<div class="wl"><span>${l} <span class="mist n">${rs.length}</span></span>${wbar(w, rs.length)}<span class="n" style="text-align:right;font-size:16px">${wr(w, rs.length)}</span></div>`; }).join("")}</div>
    </section></div>`;
  h += `<div class="g2">
  <section class="pane"><header class="ph"><h3>常用英雄</h3></header>${top.map(([id, rs]) => { const w = rs.filter(r => r.win).length, k = rs.reduce((s, r) => s + r.k, 0), d = rs.reduce((s, r) => s + r.d, 0), a = rs.reduce((s, r) => s + r.a, 0);
    return `<div class="li click" data-hero="${id}" tabindex="0">${himg(id)}<span class="nm">${esc(hname(id))}</span><span class="n mist">${rs.length} 场</span>${wbar(w, rs.length)}<span class="n">${wr(w, rs.length)}<span class="mist" style="margin-left:8px">KDA ${kdaR(k, d, a).toFixed(1)}</span></span></div>`; }).join("")}</section>
  <section class="pane"><header class="ph"><h3>位置</h3><span class="aside">估算</span></header>${P.length ? [1, 2, 3, 4, 5].map(p => { const rs = posG.get(p) || [], w = rs.filter(r => r.win).length;
    return `<div class="pl li click" data-posf="${p}" tabindex="0" style="grid-template-columns:58px 1fr 48px 46px">${posB(p)}<span class="track"><i style="width:${(rs.length / P.length * 100).toFixed(1)}%"></i></span><span class="n mist">${rs.length} 场</span><span class="n">${rs.length ? wr(w, rs.length) : "—"}</span></div>`; }).join("") : '<p class="mist">需要已解析的比赛</p>'}</section></div>`;
  return h;
}

/* 比赛 */
/* 按天分组：每天一个小标题，带当天的胜负 */
const dayKey = t => { const d = new Date(t * 1000); return d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate(); };
function dayLabel(t){
  const d = new Date(t * 1000), now = new Date(), k = dayKey(t);
  if(k === dayKey(now / 1000)) return "今天";
  if(k === dayKey(now / 1000 - 86400)) return "昨天";
  const wd = "日一二三四五六"[d.getDay()];
  return (d.getFullYear() !== now.getFullYear() ? d.getFullYear() + " 年 " : "") + `${d.getMonth() + 1} 月 ${d.getDate()} 日，星期${wd}`;
}
function minuteStats(r,minute){
  const m=r.m,p=r.an?.me;
  if(!p || !m || (m.dur>0 && m.dur<minute*60)) return {};
  const stats=tempoPlayer(m,p,minute), level=sampleAt(m,p.levels,minute);
  const exact=Number.isInteger(level) && level>0 && level<=30;
  return {...stats,lh:vLH(m,p,minute),dn:vDN(m,p,minute),damage:sampleAt(m,p.hdt,minute),
    level:exact?level:stats.level,estimated:!exact && stats.level!=null};
}
function minuteHtml(r,minute){
  const {k,d,a,lh,dn,gold,level,estimated,damage}=minuteStats(r,minute);
  return `<div class="mr-kda"><div><div class="k n">${fmt(k)}<i>/</i><span class="d">${fmt(d)}</span><i>/</i>${fmt(a)}</div><small>${minute} 分钟 K/D/A</small></div></div>
    <div class="mr-stats minute-stats">
      <div><span>正/反补</span><b>${fmt(lh)}/${fmt(dn)}</b></div>
      <div><span>经济</span><b>${fmt(gold)}</b></div>
      <div><span>等级</span><b>${estimated?"≈":""}${fmt(level)}</b></div>
      <div><span>伤害</span><b>${fmt(damage)}</b></div>
    </div>`;
}
function matchRankHtml(r){
  const medal=matchMedal(r);
  if(!medal && (r.lobby??r.m?.lobby)!==7) return "";
  if(!medal) return '<span class="tag match-rank rank-unknown" title="缺少比赛段位数据">段位未知</span>';
  const tier=Math.floor(medal.tier/10), stars=medal.tier%10;
  const label=RANKS[tier] + (tier<8?" "+stars:"");
  const estimated=medal.source==="median";
  const detail=estimated?"已知玩家段位中位数 ("+medal.count+"/10)":"比赛平均段位";
  return `<span class="rank match-rank r${tier}" data-rank="${medal.tier}" data-rank-source="${medal.source}" title="${esc(detail)}">
    <span class="match-rank-symbol" aria-hidden="true">◆</span><span class="match-rank-label">${estimated?"≈ ":""}${esc(label)}</span>${tier<8?`<span class="match-rank-stars" aria-hidden="true">${"★".repeat(stars)}</span>`:""}</span>`;
}
// Compact rows reuse the final match rating and the existing team MVP award.
function compactAwards(r){
  const an=r.an;
  const award=an?.mvp==="MVP"?"胜方 MVP":an?.mvp==="败方MVP"?"败方MVP":"";
  return `<span class="compact-awards"><span class="compact-award-slot">${award?`<span class="mvp compact-mvp ${an.mvp==="MVP"?"winning":"losing"}">${award}</span>`:""}</span><span class="compact-score" title="全场表现评分">${scB(an?.score)}</span></span>`;
}
function gameLine(r,canReview,compact=false){
  const score=compact && S.T!==ALL ? minuteStats(r,S.T) : r;
  const unknown=r.m?.winnerKnown===false;
  const result=unknown?"未知":r.win?"胜":"负";
  const tone=unknown?"mist":r.win?"up":"down";
  const label=esc(hname(r.hero));
  const heroHtml=`${himg(r.hero,"hs")}<b class="game-name">${label}</b>`;
  const rank=(S.tab==="matches"||matchMedal(r))?matchRankHtml(r):"";
  const summary=`${compact?`<span class="compact-hero">${heroHtml}</span>`:heroHtml}${compact?compactAwards(r):""}<b class="${tone}${compact?" compact-result":""}">${result}</b>
    <span class="game-kda n">${fmt(score.k)}/${fmt(score.d)}/${fmt(score.a)}</span><span class="mist n${compact?" compact-duration":""}">${dur(Math.floor(r.dur))}</span>`;
  const review=canReview && r.m?.parsed;
  return `<div class="game-line">
    <div class="game-main${compact?" compact-main":""}">${summary}<span class="game-extra mist">${ago(r.start)}</span>${compact?`<span class="compact-rank">${rank}</span>`:rank}</div>
    ${review ? `<button class="game-action" type="button" data-review="${r.id}" aria-label="复盘 ${label} ${r.id}">复盘</button>`
      : `<button class="game-action" type="button" data-locate="${r.id}" aria-label="${r.m?.parsed?"详情":"未解析"}，查看比赛 ${r.id}">${r.m?.parsed?"详情":"未解析"}</button>`}
  </div>`;
}

function recentGames(F){
  const rows=tempoRows(F).slice(0,5);
  if(!rows.length) return "";
  return `<section class="pane recent-games"><header class="ph"><h3>最近 ${rows.length} 场</h3>
    <button type="button" class="lnk" data-tab="matches">查看比赛 ›</button></header>
    <div class="recent-grid">${rows.map(r=>gameLine(r,true)).join("")}</div></section>`;
}

function withDays(F, n){
  const eligible=new Set(tempoRows(F).map(r=>r.id));
  const tally = new Map(); F.forEach(r => { const k = dayKey(r.start), o = tally.get(k) || {w:0, l:0}; r.win ? o.w++ : o.l++; tally.set(k, o); });
  let last = null, h = "";
  F.slice(0, n).forEach(r => { const k = dayKey(r.start);
    if(k !== last){ last = k; const o = tally.get(k);
      h += `<div class="dayh"><b>${dayLabel(r.start)}</b><span class="n"><span class="up">${o.w} 胜</span> <span class="down">${o.l} 负</span></span><i style="--w:${(o.w / (o.w + o.l) * 100).toFixed(0)}%"></i></div>`; }
    if(!S.compactMatches) h += cardHtml(r,eligible.has(r.id));
    else {
      const open=S.open.has(r.id);
      h += `<div class="compact-game">
        <button type="button" data-expand="${r.id}" aria-expanded="${open}" aria-label="${open?"收起":"展开"}比赛 ${r.id}">${CHEV}</button>
        ${gameLine(r,eligible.has(r.id),true)}
      </div>`;
      if(open) h += r.an ? `<div class="detail">${detailHtml(r)}</div>` : cardHtml(r);
    } });
  return h;
}
function matchesHtml(F){
  const n = Math.min(F.length, S.showN), rest = F.length - n;
  return `<div class="mtool"><span class="mist">${F.length < S.rows.length ? `已筛选 ${F.length}/${S.rows.length} 场` : `共 ${F.length} 场`}</span><button type="button" data-density role="switch" aria-checked="${!!S.compactMatches}"><span>紧凑列表</span><span class="density-track" aria-hidden="true"></span></button><button type="button" class="lnk" data-csv="1">导出 CSV</button></div>` + withDays(F, n) + (rest > 0 ? `<button type="button" class="more" data-more="1">加载更多 · 剩余 ${rest} 场</button>` : "");
}
const CHEV = '<svg class="mr-arrow" viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
// Report recorded gaps independently of the final result.
function matchWhy(r){
  const t=S.T, lanes=t===10;
  const choices=lanes ? LANES.map(({id})=>({
    ...(r.an?.lanes?.[id] ?? laneCompare(r.m,r.rad,id,t)),
    label:ROLE_CN[roleKey(id,r.rad)]
  })) : Object.values(r.an?.pc ?? posCompare(r.m,r.rad,t)).map(c=>({
    ...c,label:c.k+"号位"+(c.k===r.an?.me?.pos?"（你）":"")
  }));
  // Match the verdict scale, including per-player normalization on uneven lanes.
  const best=choices.filter(c=>Number.isFinite(c.mix) && (GOODV(c.verdict)||BADV(c.verdict)))
    .sort((a,b)=>Math.abs(b.mix)-Math.abs(a.mix) || Math.abs(b.diff)-Math.abs(a.diff))[0];
  if(!best) return [];
  const gap=(label,n)=>label+(n>0?"领先":n<0?"落后":"持平")+(n?" "+fmt(Math.abs(n)):"");
  const prefix=best.perHead?"人均":"";
  const facts=[best.label+" "+(t===ALL?"全局":t+" 分钟")+" "+V[best.verdict][0],
    gap(prefix+"经济",Math.round(best.diff))];
  if(Number.isFinite(best.xdiff)) facts.push(gap(prefix+"经验",Math.round(best.xdiff)));
  return [facts.join(" · ")];
}
// Only retain compact display values. A refreshed match replaces the cache key.
const cardBriefs=new WeakMap();
function cardBrief(r){
  if(!r.m?.parsed || !r.an) return null;
  const cached=cardBriefs.get(r.m);
  if(cached && cached.slot===r.slot && cached.rad===r.rad) return cached.value;
  const frames=reviewFrames(r);
  cacheLossReview(r.m,frames[4]);
  const value=attributionHtml(r,frames,true);
  cardBriefs.set(r.m,{slot:r.slot,rad:r.rad,value});
  return value;
}
function whyHtml(r,brief){
  if(brief){
    const {personal,result,evidence,pressure,leader}=brief;
    const side=p=>p.rad===r.rad?"己方":"敌方";
    const player=p=>side(p)+" "+hname(p.hero);
    const parts=[];
    if(result) parts.push(`<span class="brief-result">${esc(result)}${evidence?` <strong class="n">${esc(evidence)}</strong>`:""}</span>`);
    if(personal) parts.push(`<span><em>个人作用</em>${esc(personal)}</span>`);
    if(pressure) parts.push(`<span class="brief-risk"><em>背锅位</em>${pressure.rad===r.rad && pressure.slot===r.slot?"我":esc(player(pressure))}</span>`);
    if(leader && !pressure) parts.push(`<span><em>节奏掌控者</em>${esc(player(leader))}</span>`);
    if(parts.length) return `<div class="mr-why brief"><b>战况</b>${parts.join("")}</div>`;
  }
  const p = matchWhy(r);
  return p.length ? `<div class="mr-why ${r.win ? "w" : "l"}" style="grid-area:why"><b>战况</b>${p.map(esc).join("；")}</div>` : "";
}
function cardHtml(r,canReview=false){
  const an = r.an, me = an && an.me, T = S.T, open = S.open.has(r.id);
  let lane, map = "";
  if(an && !laneMode()){
    map = `<div class="mr-map">${posGlyph(an.pc, me.pos, {label:"本场五个位置的对位结果"})}</div>`;
    const c = me.pos ? an.pc[me.pos] : null;
    lane = `<div class="top"><b>${me.pos ? me.pos + "号位" : "位置未知"}</b>${c && c.verdict ? vPill(c.verdict) : ""}</div>` +
      (an.opp && c && c.verdict ? `<div class="vsl"><span class="vl">对位</span><span title="对位：${esc(hname(an.opp.hero))}">${himg(an.opp.hero, "hs")}</span>${tug(c.pct, .35, "", "与对位的经济差")}<span class="vn"><span class="mist">经济</span> <b class="n ${cls(Math.round(an.oppG))}">${sign(an.oppG)}</b><span class="mist">经验</span> <b class="n ${cls(Math.round(an.oppX))}">${sign(an.oppX)}</b></span></div>` : '<div class="mist">没有找到同位置的对手</div>');
  }else if(an){
    map = `<div class="mr-map">${matchMap(r)}</div>`;
    const k = me.lane ? roleKey(me.lane, r.rad) : null;
    const solo = an.myL && an.myL.A && an.myL.B && an.myL.A.length === 1 && an.myL.B.length === 1;
    lane = `<div class="top">${k && me.lane <= 3 ? `<b>${ROLE_CN[k]}</b>` : '<b class="mist">野区或游走</b>'}${an.myL ? vPill(an.v) : ""}${an.v && !solo ? `<span class="mist" style="font-size:12px">全路</span><span class="n ${cls(Math.round(an.myL.diff))}">${sign(an.myL.diff)}</span>` : ""}</div>` +
      (an.opp ? `<div class="vsl"><span class="vl">对位</span><span title="对位：${esc(hname(an.opp.hero))}">${himg(an.opp.hero, "hs")}</span>${tug(rel(vG(r.m,me,T), vG(r.m,an.opp,T)), .35, "", "与对位的经济差")}<span class="vn"><span class="mist">经济</span> <b class="n ${cls(Math.round(an.oppG))}">${sign(an.oppG)}</b><span class="mist">经验</span> <b class="n ${cls(Math.round(an.oppX))}">${sign(an.oppX)}</b></span></div>` : '<div class="mist">这一路没有对位</div>');
  }else{ map = `<div class="mr-map ghost">${mapSvg({}, {label:"这场还没有对线数据"})}</div>`; const imp = '<button type="button" class="lnk" data-import="1">导入录像</button>', ps = parseState(r), q = PQ[r.id], btn = t => `<button type="button" class="lnk" data-parse="${r.id}">${t}</button>`;
    lane = `<div class="mr-pending ps-${ps}">${ps === "wait" ? `<b><i class="pdot"></i>解析排队中</b><span>${Math.max(1, Math.round((nowS() - q.t) / 60))} 分钟前提交 · 自动刷新</span>` :
      ps === "expired" ? `<b>录像可能过期</b><span>超过 ${REPLAY_DAYS} 天 · ${btn("仍然尝试")}${imp}</span>` :
      ps === "timeout" ? `<b>解析超时（${PARSE_WAIT_MIN} 分钟）</b><span>${btn("再试一次")}${imp}</span>` :
      ps === "refused" ? `<b>解析请求被拒绝</b><span>${btn("再试一次")}${imp}</span>` :
      ps === "none" ? `<b>未解析</b><span>${btn("请求解析")}${imp}</span>` : "<span>正在读取详细数据…</span>"}</div>`; }
  const SRC = {stratz:"STRATZ", replay:"本地录像"};
  const pc = r.an ? paceAt(r, paceT()) : null;
  const tags = (pc != null && Math.abs(pc) >= .08 ? `<span class="tag pace ${pc > 0 ? "up" : "down"}" title="${paceT()} 分钟经济和${esc((ghostOf(r) || {}).label || "平时")}相比">${paceWord(pc)}</span>` : "") + (r.lobby === 7 ? '<span class="tag">天梯</span>' : "") + matchRankHtml(r) + (r.party > 1 ? `<span class="tag">${r.party} 人组排</span>` : "") + (T!==ALL && r.m && SRC[r.m.src] ? `<span class="tag src">${SRC[r.m.src]}</span>` : "");
  const kp = an && an.kp != null;
  const why = an ? whyHtml(r,T===ALL ? cardBrief(r) : null) : "";
  const gp=myGap(r,T), gpShow=gp ? `<div class="gapl">${esc(gapText(gp,true))}</div>` : "";
  let h = `<article class="mr ${T!==ALL?"at-minute":""} ${r.win ? "win" : "loss"}${open ? " open" : ""}${why ? " has-why" : ""}" data-id="${r.id}"${an ? ` tabindex="0" aria-expanded="${open}"` : ""}>
    <div class="mr-art">${himg(r.hero, "art")}<div class="who"><b>${esc(hname(r.hero))}</b>${an ? posB(an.pos) : ""}</div></div>
    <div class="mr-res"><div class="l1"><span class="res">${r.win ? "胜" : "负"}</span><span class="n">${dur(Math.floor(r.dur))}</span></div><div class="md">${esc(modeName(r))}</div><div class="l3">${sideB(r.rad)}<span>${ago(r.start)}</span></div>${tags ? `<div class="tags">${tags}</div>` : ""}</div>
    ${T!==ALL ? minuteHtml(r,T) : `<div class="mr-kda">${an ? `<div class="rg">${ring(an.score)}<small>评分</small></div>` : ""}<div><div class="k n">${r.k}<i>/</i><span class="d">${r.d}</span><i>/</i>${r.a}</div>${an && an.mvp ? `<span class="mvp">${an.mvp}</span>` : ""}</div></div>
    <div class="mr-stats"><div><span>KDA Ratio</span><b>${[r.k,r.d,r.a].every(Number.isFinite)?kdaR(r.k,r.d,r.a).toFixed(2):"—"}</b></div><div><span>GPM</span><b>${fmt(r.gpm)}</b>${T===ALL?"":`<i>XPM ${fmt(r.xpm)}</i>`}</div><div><span>${kp ? "参战" : "伤害"}</span><b>${kp ? Math.round(an.kp * 100) + "%" : kAbs(r.hd)}</b>${kp ? `<i>伤害 ${kAbs(r.hd)}</i>` : ""}</div></div>`}
    ${map}<div class="mr-lane">${lane}${gpShow}${canReview && an && r.m?.parsed ? `<button type="button" class="lnk card-review" data-review="${r.id}" aria-label="复盘 ${esc(hname(r.hero))} ${r.id}">复盘 ›</button>` : ""}</div>${why}
    <div class="mr-items"${T!==ALL?' title="全场最终装备"':""}>${(me ? me.items : r.items).map(i => iimg(i)).join("")}${me && me.nt ? iimg(me.nt, true) : ""}</div>
    ${an ? CHEV : ""}</article>`;
  if(open && an) h += `<div class="detail">${detailHtml(r)}</div>`;
  return h;
}
