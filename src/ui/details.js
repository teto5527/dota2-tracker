function statePane(F){
  const sd = stateData(F); if(sd.multi < 3 || sd.base == null) return "";
  const pc = v => Math.round(v * 100);
  const row = o => { const w = Math.round(o.w * o.n);
    return `<div class="wl"><span>${o.label} <span class="mist n">${o.n}</span></span><span class="wbar st-bar">${o.n ? `<i style="width:${(o.w * 100).toFixed(1)}%"></i>` : ""}<b class="base" style="left:${(sd.base * 100).toFixed(1)}%"></b></span><span class="n" style="text-align:right;font-size:16px">${wr(w, o.n)}</span></div>`; };
  const seq = sd.by.filter(o => o.n), cond = [sd.L2, sd.W2, sd.night].filter(o => o.n >= 4);
  const block = (t, rs) => rs.length ? `<div><div class="wl wl-h"><span>${t}</span><span></span><span>胜率</span></div>${rs.map(row).join("")}</div>` : "";
  return `<section class="pane stackp state"><header class="ph"><h3>状态</h3><span class="aside">${sd.nS} 次连打，平均每次 ${sd.avgS.toFixed(1)} 把；竖线是平时胜率 ${pc(sd.base)}%</span></header>
    <div class="st2">${block("一次连打的第几把", seq)}${block(sd.night.n >= 4 ? "连输、连赢和深夜" : "连输、连赢之后", cond)}</div></section>`;
}
/* 最近的输赢是怎么来的：哪一路在 10 分钟被打爆，哪个位置在 20 分钟掌握了节奏 */
function recentCauses(F){
  const out = [];
  const _push = out.push.bind(out); out.push = o => _push(Object.assign({grp:"why"}, o));
  const R = F.filter(r => r.an).slice(0, CAUSE_N), Ls = R.filter(r => !r.win), Ws = R.filter(r => r.win);
  out.ctx = {n:R.length, w:Ws.length, l:Ls.length};
  const b = v => `<b class="n">${v}</b>`, head = rs => `${rs === Ls ? "输" : "赢"}的 ${rs.length} 场里，`;
  if(Ls.length >= 3){
    const cnt = {off:0, mid:0, safe:0}, mine = {off:0, mid:0, safe:0};
    Ls.forEach(r => LANES.forEach(L => { const c = laneCompare(r.m, r.rad, L.id, 10); if(c.verdict === "stomped"){ const k = roleKey(L.id, r.rad); cnt[k]++; if(r.an.me.lane === L.id) mine[k]++; } }));
    const top = ROLES.slice().sort((x, y) => cnt[y] - cnt[x])[0], tot = ROLES.reduce((s, k) => s + cnt[k], 0);
    if(cnt[top] >= 2 && cnt[top] >= Ls.length * .4)
      out.push({t:"bad", h:`输的比赛常从${ROLE_CN[top]}崩开`, d:`${head(Ls)}${b(cnt[top])} 场${ROLE_CN[top]}在 10 分钟被碾压${mine[top] ? `，${b(mine[top])} 场是你走的这一路` : "，都不是你走的路"}`});
    else if(tot <= Ls.length * .3)
      out.push({t:"", h:"输的比赛多半不是输在对线", d:`${head(Ls)}10 分钟被碾压的路一共只有 ${b(tot)} 次，差距主要是中后期拉开的`});
  }
  // 输的比赛通常在哪个时段被拉开
  if(Ls.length >= 3){
    const bk = [[0, 10, "前 10 分钟"], [10, 20, "10–20 分钟"], [20, 30, "20–30 分钟"], [30, 45, "30–45 分钟"], [45, 999, "45 分钟以后"]], cnt = bk.map(() => 0);
    let got = 0;
    Ls.forEach(r => { const sw = r.m.ga && r.m.ga.length ? keySwing(r.m.ga.map(v => v * (r.rad ? 1 : -1)), false) : null; if(!sw) return; got++;
      const mid = (sw.a + sw.b) / 2, i = bk.findIndex(([a, z]) => mid >= a && mid < z); if(i >= 0) cnt[i]++; });
    const i = cnt.indexOf(Math.max(...cnt));
    if(got >= 3 && cnt[i] >= 2 && cnt[i] >= got * .4)
      out.push({t:"bad", h:`输的比赛多在${bk[i][2]}被拉开`, d:`${head(Ls)}${b(cnt[i])} 场全队经济变化最大的一段落在${bk[i][2]}${i === 0 ? "，对线期就已经落后" : i >= 3 ? "，大后期的团战和决策是关键" : ""}`});
  }
  // 节奏：每场比赛里 20 分钟经济领先对位最多的那个位置
  const tempo = (rs, win) => { const c = {}, me = {};
    rs.forEach(r => { const pc = posCompare(r.m, r.rad, 20); let best = null;
      [1, 2, 3, 4, 5].forEach(k => { const x = pc[k]; if(!x || x.diff == null) return; const v = win ? x.diff : -x.diff; if(v > 300 && (!best || v > best.v)) best = {k, v}; });
      if(best){ c[best.k] = (c[best.k] || 0) + 1; if(r.an.me.pos === best.k) me[best.k] = (me[best.k] || 0) + 1; } });
    const k = Object.keys(c).sort((x, y) => c[y] - c[x])[0]; return k ? {k:+k, n:c[k], me:me[k] || 0} : null; };
  if(Ws.length >= 3){ const t = tempo(Ws, true);
    if(t && t.n >= 2 && t.n >= Ws.length * .35) out.push({t:"good", h:t.me * 2 >= t.n ? `赢的比赛常是你在带节奏` : `赢的比赛靠我方 ${t.k} 号位带节奏`,
      d:`${head(Ws)}${b(t.n)} 场是我方 ${t.k} 号位在 20 分钟领先对位最多${t.me ? `，${b(t.me)} 场就是你` : ""}`}); }
  if(Ls.length >= 3){ const t = tempo(Ls, false);
    if(t && t.n >= 2 && t.n >= Ls.length * .35) out.push({t:"bad", h:`输的比赛常被对方 ${t.k} 号位带走节奏`,
      d:`${head(Ls)}${b(t.n)} 场是对方 ${t.k} 号位在 20 分钟领先对位最多${t.me ? `，${b(t.me)} 场他压的正是你` : ""}`}); }
  return out;
}
/* 要点：从数据里挑出最值得注意的几条 */
function insights(F){
  const T = S.T, P = F.filter(r => r.an), out = recentCauses(F).slice(), MIN = 3;
  if(P.length < 6) return out;
  const b = v => `<b class="n">${v}</b>`, pc = v => Math.round(v * 100) + "%";
  // 最近 10 场的前期节奏，和自己平时比
  { const rec = P.slice(0, 10).map(r => paceAt(r, 10)).filter(v => v != null);
    if(rec.length >= 6){ const md = median(rec), slow = rec.filter(v => v <= -.05).length, fast = rec.filter(v => v >= .05).length;
      if(md <= -.07) out.push({t:"bad", h:"最近前期发育比平时慢", d:`最近 ${rec.length} 场里 ${b(slow)} 场 10 分钟经济低于你平时的水平，中位数慢 ${b(Math.round(-md * 100) + "%")}`});
      else if(md >= .07) out.push({t:"good", h:"最近前期发育比平时快", d:`最近 ${rec.length} 场里 ${b(fast)} 场 10 分钟经济高于你平时的水平，中位数快 ${b(Math.round(md * 100) + "%")}`});
    } }
  // 状态：连输之后、一次打太多把、深夜，挑掉得最多的一条
  { const si = stateInsight(F); if(si) out.push(si); }
  // 1. 最稳和最难的路 / 位置
  const groups = laneMode() ? ROLES.map(k => ({nm:ROLE_CN[k], verb:"走", x:roleAgg(P)[k]})) : [1, 2, 3, 4, 5].map(k => ({nm:k + " 号位", verb:"打", x:posAgg(P)[k]}));
  const g = groups.filter(o => o.x.my.length >= MIN && o.x.lg != null).sort((a, b) => b.x.lg - a.x.lg);
  if(g.length >= 2 && g[0].x.lg - g[g.length - 1].x.lg >= .15){
    const hi = g[0], lo = g[g.length - 1];
    out.push({t:"good", h:`${hi.verb}${hi.nm}时${MU()}最稳`, d:`${hi.x.my.length} 场里占优 ${b(pc(hi.x.lg))}；${lo.verb}${lo.nm}时只有 ${b(pc(lo.x.lg))}（${lo.x.my.length} 场）`});
  }else if(g.length === 1 || (g.length && g[0].x.my.length >= P.length * .6)){
    const o = g[0]; out.push({t:o.x.lg >= .5 ? "good" : "bad", h:`主要${o.verb}${o.nm}`, d:`${o.x.my.length} 场里${MU()}占优 ${b(pc(o.x.lg))}，平均经济差 ${b(sign(o.x.og))}`});
  }
  // 2. 最难对付的对位英雄
  const mu = [...groupBy(P.filter(r => r.an.opp && r.an.oppG != null), r => r.an.opp.hero)].map(([id, rs]) => ({id, n:rs.length, og:avg(rs.map(r => r.an.oppG))})).filter(o => o.n >= 2);
  const worst = mu.filter(o => o.og < -300).sort((a, b) => a.og - b.og)[0];
  if(worst) out.push({t:"bad", h:`最难对付：${esc(hname(worst.id))}`, d:`遇到 ${worst.n} 次，${tl(T)}平均比对位少 ${b(fmt(Math.abs(worst.og)))} 经济`, hero:worst.id});
  // 3. 前期阵亡和正补
  if(T !== ALL){
    const opp = P.filter(r => r.an.opp);
    const md = avg(opp.map(r => vD(r.m, r.an.me, T))), od = avg(opp.map(r => vD(r.m, r.an.opp, T)));
    if(md != null && od != null && opp.length >= MIN && Math.abs(md - od) >= .3)
      out.push({t:md > od ? "bad" : "good", h:md > od ? `${T} 分钟前死得比对位多` : `${T} 分钟前比对位活得久`, d:`平均阵亡 ${b(md.toFixed(1))} 次，对位 ${b(od.toFixed(1))} 次`});
    const ld = avg(opp.map(r => { const a = vLH(r.m, r.an.me, T), c = vLH(r.m, r.an.opp, T); return a == null || c == null ? null : a - c; }));
    if(ld != null && Math.abs(ld) >= 3 && opp.length >= MIN)
      out.push({t:ld > 0 ? "good" : "bad", h:ld > 0 ? "补刀压过对位" : "补刀被对位压制", d:`${T} 分钟平均正补比对位${ld > 0 ? "多" : "少"} ${b(Math.abs(Math.round(ld)))} 个`});
  }
  // 劣势局差在哪
  { const st = gapStats(P, T);
    if(st.n >= 4){
      if(st.d1 >= st.n * .5) out.push({t:"bad", h:`${MU()}劣势多半差在阵亡`, d:`${st.n} 场${MU()}劣势里，${b(st.d1)} 场少死 1 次就能拉回均势`});
      else if(st.l10 >= st.n * .5) out.push({t:"bad", h:`${MU()}劣势多半差在补刀`, d:`${st.n} 场${MU()}劣势里，${b(st.l10)} 场再补 10 刀以内就能拉回均势`});
      else if(st.big >= st.n * .5) out.push({t:"", h:`${MU()}劣势通常不是一两次失误`, d:`${st.n} 场${MU()}劣势里，${b(st.big)} 场差距超过 1 次阵亡和 15 刀，更可能是英雄或组合被克制`});
    } }
  // 4. 对线最稳的英雄
  const hs = [...groupBy(P.filter(r => r.an.v), r => r.hero)].map(([id, rs]) => ({id, n:rs.length, lg:rs.filter(r => GOODV(r.an.v)).length / rs.length})).filter(o => o.n >= MIN && o.lg >= .6).sort((a, b) => b.lg - a.lg || b.n - a.n)[0];
  if(hs) out.push({t:"good", h:`${MU()}最稳的英雄：${esc(hname(hs.id))}`, d:`${hs.n} 场里占优 ${b(pc(hs.lg))}`, hero:hs.id});
  return out.slice(0, 6);
}
function insightsHtml(F){
  const L = insights(F);
  if(!L.length) return "";
  const why = L.filter(o => o.grp === "why"), tr = L.filter(o => o.grp !== "why"), cx = recentCauses(F).ctx, nP = F.filter(r => r.an).length;
  L.forEach((o, i) => o._i = i);
  const item = o => `<div class="ins-i ${o.t}${o._i >= 3 ? " cut" : ""}"><b class="ins-h">${o.hero ? himg(o.hero) : ""}<span>${o.h}</span></b><p>${o.d}</p></div>`;
  const grp = (title, note, arr) => arr.length ? `<div class="ins-grp${arr.every(o => o._i >= 3) ? " allcut" : ""}"><h4>${title}<span class="mist">${note}</span></h4><div class="ins-g">${arr.map(item).join("")}</div></div>` : "";
  const clip = L.length > 3 && !S.insAll;
  return `<section class="pane stackp ins${clip ? " clip" : ""}"><header class="ph"><h3>要点</h3></header>
    ${grp("输赢原因", cx ? `最近 ${cx.n} 场有详细数据的比赛，${cx.w} 胜 ${cx.l} 负` : "", why)}${grp("强项和弱项", `${nP} 场有详细数据的比赛，按 ${tl(S.T)}统计`, tr)}
    ${clip ? `<button type="button" class="lnk insmore" data-insmore="1">再看 ${L.length - 3} 条</button>` : ""}</section>`;
}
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
  <section class="pane"><header class="ph"><h3>能力</h3><span class="aside">同英雄百分位，虚线为 50</span></header>${P.some(r => r.an.me.bm) ? radarSvg(radar) : '<p class="mist">需要已解析的比赛</p>'}</section>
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
function withDays(F, n){
  const tally = new Map(); F.forEach(r => { const k = dayKey(r.start), o = tally.get(k) || {w:0, l:0}; r.win ? o.w++ : o.l++; tally.set(k, o); });
  let last = null, h = "";
  F.slice(0, n).forEach(r => { const k = dayKey(r.start);
    if(k !== last){ last = k; const o = tally.get(k);
      h += `<div class="dayh"><b>${dayLabel(r.start)}</b><span class="n"><span class="up">${o.w} 胜</span> <span class="down">${o.l} 负</span></span><i style="--w:${(o.w / (o.w + o.l) * 100).toFixed(0)}%"></i></div>`; }
    h += cardHtml(r); });
  return h;
}
function matchesHtml(F){
  const n = Math.min(F.length, S.showN), rest = F.length - n;
  return `<div class="mtool"><span class="mist">${F.length} 场比赛${F.length < S.rows.length ? `（共 ${S.rows.length} 场，已筛选）` : ""}</span><button type="button" class="lnk" data-csv="1">导出表格（CSV）</button></div>` + withDays(F, n) + (rest > 0 ? `<button type="button" class="more" data-more="1">再显示 ${Math.min(30, rest)} 场<span>还有 ${rest} 场</span></button>` : "");
}
const CHEV = '<svg class="mr-arrow" viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
/* 每场比赛一句话说明输赢的关键：哪一路在 10 分钟被打爆或打爆对面，哪个位置在 20 分钟领先最多 */
function matchWhy(r){
  const m = r.m, parts = [];
  const lanes = LANES.map(L => ({k:roleKey(L.id, r.rad), c:laneCompare(m, r.rad, L.id, 10)}));
  const bad = lanes.filter(x => x.c.verdict === "stomped").map(x => ROLE_CN[x.k]), good = lanes.filter(x => x.c.verdict === "stomp").map(x => ROLE_CN[x.k]);
  if(!r.win && bad.length) parts.push(bad.join("、") + " 10 分钟被碾压");
  if(r.win && good.length) parts.push(good.join("、") + " 10 分钟碾压对面");
  const n = Math.min(TMAX, Math.max(...m.players.map(p => p.g.length)) - 1);
  if(n >= 15){
    const pc = posCompare(m, r.rad, Math.min(20, n)); let best = null;
    [1, 2, 3, 4, 5].forEach(k => { const x = pc[k]; if(!x || x.diff == null) return; const v = r.win ? x.diff : -x.diff; if(v > 1000 && (!best || v > best.v)) best = {k, v}; });
    if(best) parts.push(`${r.win ? "我方" : "对方"} ${best.k} 号位 ${Math.min(20, n)} 分钟领先对位 ${kf(best.v).replace("+", "")}${r.an.me.pos === best.k ? (r.win ? "（你）" : "（压的是你）") : ""}`);
  }
  return parts;
}
function whyHtml(r){
  const p = matchWhy(r);
  return p.length ? `<div class="mr-why ${r.win ? "w" : "l"}" style="grid-area:why"><b>${r.win ? "赢在" : "输在"}</b>${p.map(esc).join("；")}</div>` : "";
}
function cardHtml(r){
  const an = r.an, me = an && an.me, T = S.T, open = S.open.has(r.id);
  let lane, map = "";
  if(an && !laneMode()){
    map = `<div class="mr-map">${posGlyph(an.pc, me.pos, {label:"本场五个位置的对位结果"})}</div>`;
    const c = me.pos ? an.pc[me.pos] : null;
    lane = `<div class="top"><b>${me.pos ? me.pos + "号位对位" : "位置未知"}</b>${c && c.verdict ? vPill(c.verdict) : ""}</div>` +
      (an.opp && c && c.verdict ? `<div class="vsl"><span class="vl">对位</span><span title="对位：${esc(hname(an.opp.hero))}">${himg(an.opp.hero, "hs")}</span>${tug(c.pct, .35, "", "与对位的经济差")}<span class="vn"><span class="mist">经济</span> <b class="n ${cls(Math.round(an.oppG))}">${sign(an.oppG)}</b><span class="mist">经验</span> <b class="n ${cls(Math.round(an.oppX))}">${sign(an.oppX)}</b></span></div>` : '<div class="mist">没有找到同位置的对手</div>');
  }else if(an){
    map = `<div class="mr-map">${matchMap(r)}</div>`;
    const k = me.lane ? roleKey(me.lane, r.rad) : null;
    const solo = an.myL && an.myL.A && an.myL.B && an.myL.A.length === 1 && an.myL.B.length === 1;
    lane = `<div class="top">${k && me.lane <= 3 ? `<b>${ROLE_CN[k]}</b>` : '<b class="mist">野区或游走</b>'}${an.myL ? vPill(an.v) : ""}${an.v && !solo ? `<span class="mist" style="font-size:12px">全路</span><span class="n ${cls(Math.round(an.myL.diff))}">${sign(an.myL.diff)}</span>` : ""}</div>` +
      (an.opp ? `<div class="vsl"><span class="vl">对位</span><span title="对位：${esc(hname(an.opp.hero))}">${himg(an.opp.hero, "hs")}</span>${tug(rel(at(me.g, T), at(an.opp.g, T)), .35, "", "与对位的经济差")}<span class="vn"><span class="mist">经济</span> <b class="n ${cls(Math.round(an.oppG))}">${sign(an.oppG)}</b><span class="mist">经验</span> <b class="n ${cls(Math.round(an.oppX))}">${sign(an.oppX)}</b></span></div>` : '<div class="mist">这一路没有对位</div>');
  }else{ map = `<div class="mr-map ghost">${mapSvg({}, {label:"这场还没有对线数据"})}</div>`; const imp = '<button type="button" class="lnk" data-import="1">导入录像</button>', ps = parseState(r), q = PQ[r.id], btn = t => `<button type="button" class="lnk" data-parse="${r.id}">${t}</button>`;
    lane = `<div class="mr-pending ps-${ps}">${ps === "wait" ? `<b><i class="pdot"></i>等待 OpenDota 解析</b><span>${Math.max(1, Math.round((nowS() - q.t) / 60))} 分钟前已提交，完成后自动刷新</span>` :
      ps === "expired" ? `<b>录像大概率已过期</b><span>超过 ${REPLAY_DAYS} 天的比赛通常无法再解析${btn("仍然尝试")}${imp}</span>` :
      ps === "timeout" ? `<b>等了 ${PARSE_WAIT_MIN} 分钟还没解析完</b><span>OpenDota 可能处理失败了${btn("再试一次")}${imp}</span>` :
      ps === "refused" ? `<b>OpenDota 没有接受解析请求</b><span>${btn("再试一次")}${imp}</span>` :
      ps === "none" ? `<b>还没有解析</b><span>${btn("请求解析")}${imp}</span>` : "<span>正在读取详细数据…</span>"}</div>`; }
  const SRC = {stratz:"STRATZ", replay:"本地录像"};
  const pc = r.an ? paceAt(r, paceT()) : null;
  const tags = (pc != null && Math.abs(pc) >= .08 ? `<span class="tag pace ${pc > 0 ? "up" : "down"}" title="${paceT()} 分钟经济和${esc((ghostOf(r) || {}).label || "平时")}相比">${paceWord(pc)}</span>` : "") + (r.lobby === 7 ? '<span class="tag">天梯</span>' : "") + (r.party > 1 ? `<span class="tag">${r.party} 人组排</span>` : "") + (r.m && SRC[r.m.src] ? `<span class="tag src">${SRC[r.m.src]}</span>` : "");
  const kp = an && an.kp != null;
  const why = an ? whyHtml(r) : "";
  const gp = an ? myGap(r, T) : null, gpShow = gp && (gp.deaths === 1 || (!gp.sup && gp.lh != null && gp.lh <= 20)) ? `<div class="gapl" title="估算：一个正补约 40 经济，少死一次约等于双方经济经验各变化数百">差一点：${gapText(gp, true)}</div>` : "";
  let h = `<article class="mr ${r.win ? "win" : "loss"}${open ? " open" : ""}${why ? " has-why" : ""}" data-id="${r.id}"${an ? ` tabindex="0" aria-expanded="${open}"` : ""}>
    <div class="mr-art">${himg(r.hero, "art")}<div class="who"><b>${esc(hname(r.hero))}</b>${an ? posB(an.pos) : ""}</div></div>
    <div class="mr-res"><div class="l1"><span class="res">${r.win ? "胜" : "负"}</span><span class="n">${dur(r.dur)}</span></div><div class="md">${esc(modeName(r))}</div><div class="l3">${sideB(r.rad)}<span>${ago(r.start)}</span></div>${tags ? `<div class="tags">${tags}</div>` : ""}</div>
    <div class="mr-kda">${an ? `<div class="rg">${ring(an.score)}<small>评分</small></div>` : ""}<div><div class="k n">${r.k}<i>/</i><span class="d">${r.d}</span><i>/</i>${r.a}</div><small>KDA ${kdaR(r.k, r.d, r.a).toFixed(2)}</small>${an && an.mvp ? `<span class="mvp">${an.mvp}</span>` : ""}</div></div>
    <div class="mr-stats"><div><span>正补</span><b>${fmt(r.lh)}</b>${me && T !== ALL && atn(me.lht, T) != null ? `<i>${T} 分钟 ${atn(me.lht, T)}</i>` : ""}</div><div><span>GPM</span><b>${fmt(r.gpm)}</b><i>XPM ${fmt(r.xpm)}</i></div><div><span>${kp ? "参战" : "伤害"}</span><b>${kp ? Math.round(an.kp * 100) + "%" : kAbs(r.hd)}</b>${kp ? `<i>伤害 ${kAbs(r.hd)}</i>` : ""}</div></div>
    ${map}<div class="mr-lane">${lane}${gpShow}</div>${why}
    <div class="mr-items">${(me ? me.items : r.items).map(i => iimg(i)).join("")}${me && me.nt ? iimg(me.nt, true) : ""}</div>
    ${an ? CHEV : ""}</article>`;
  if(open && an) h += `<div class="detail">${detailHtml(r)}</div>`;
  return h;
}
function detailHtml(r){
  const tabs = [["lane", MU()],["board","计分板"],["curve","曲线"],["perf","表现"]], cur = S.dtab[r.id] || "lane";
  const body = {lane:laneMode() ? laneDetail : posDetail, board:boardDetail, curve:curveDetail, perf:perfDetail}[cur](r);
  return `<div class="dtabs">${tabs.map(t => `<button type="button" data-dtab="${r.id}|${t[0]}" class="${cur === t[0] ? "on" : ""}">${t[1]}</button>`).join("")}
    <span class="sp"></span><span class="mist" style="font-size:12px">数据来源 ${({stratz:"STRATZ", replay:"本地录像"})[r.m.src] || "OpenDota"}，比赛编号 ${r.id}</span><a href="https://www.opendota.com/matches/${r.id}" target="_blank" rel="noopener">OpenDota</a><a href="https://stratz.com/matches/${r.id}" target="_blank" rel="noopener">STRATZ</a><button type="button" class="lnk cpy" data-poster="${r.id}">生成海报</button><button type="button" class="lnk cpy" data-copy="${r.id}">${S.copied === r.id ? "已复制" : canShare() ? "分享战报" : "复制战报"}</button></div>${body}`;
}
function duelSide(r, p, right){
  if(!p) return `<div class="d-side ${right ? "r" : "l"} mist">无人</div>`;
  const who = p.slot === r.slot ? "<b style='color:var(--gilt)'>我</b>" : esc((p.name || "匿名").slice(0, 10));
  return `<div class="d-side ${right ? "r" : "l"}">${hcell(p.hero)}<span class="who">${posB(p.pos)}${who}</span></div>`;
}
function duelStats(r, p, right){
  if(!p) return `<div class="d-stats ${right ? "r" : "l"}"></div>`;
  const T = S.T, m = r.m, lh = vLH(m, p, T), dn = vDN(m, p, T), d = vD(m, p, T);
  const cells = [[fmt(vG(m, p, T)), "经济"], [fmt(vX(m, p, T)), "经验"],
    [T === ALL ? `${p.k}/${p.d}/${p.a}` : vK(m, p, T) + "/" + (d == null ? "?" : d), T === ALL ? "杀/死/助" : "杀/死"],
    [lh == null ? "—" : lh + "/" + (dn == null ? "—" : dn), "正/反补"]];
  return `<div class="d-stats ${right ? "r" : "l"}">${cells.map(c => `<div><span class="n">${c[0]}</span><small>${c[1]}</small></div>`).join("")}</div>`;
}
function posDetail(r){
  const an = r.an, T = S.T;
  let h = `<div class="ld"><div class="ld-map">${posGlyph(an.pc, an.me.pos, {big:1})}<p>${tl(T)}经济差</p></div><div><section class="lane"><header><b>五个位置对位</b><span class="mist">${tl(T)}，我方每个位置和对方同位置比较</span></header>`;
  for(let k = 1; k <= 5; k++){
    const c = an.pc[k], p = c.a, q = c.b;
    const mid = p && q ? `<div class="d-mid">${vPill(c.verdict)}${tug(c.pct, .4)}<span class="n"><span class="mist">经济</span> <span class="${cls(Math.round(c.diff))}">${sign(c.diff)}</span>　<span class="mist">经验</span> <span class="${cls(Math.round(c.xdiff))}">${sign(c.xdiff)}</span></span></div>` : '<div class="d-mid mist">—</div>';
    h += `<div class="duel${p && p.slot === r.slot ? " me" : ""}">${duelSide(r, p)}${duelStats(r, p)}${mid}${duelStats(r, q, true)}${duelSide(r, q, true)}</div>`;
    if(p && p.slot === r.slot){ const gt = gapText(laneGap(c, r.m, an.me, T)); if(gt) h += `<p class="gapd"><b>差多少能赢线</b>${esc(gt)}</p>`; }
  }
  return h + "</section></div></div>";
}
function laneDetail(r){
  const an = r.an, T = S.T;
  let h = `<div class="ld"><div class="ld-map">${matchMap(r, true)}<p>${T} 分钟经济差</p></div><div>`;
  ROLES.forEach(k => {
    const L = LANES.find(l => l.id === LANE_OF(k, r.rad)), c = an.lanes[L.id];
    const gpL = an.me.lane === L.id ? gapText(laneGap(c, r.m, an.me, T)) : "";
    h += `<section class="lane${gpL ? " has-gap" : ""}"><header><b>${ROLE_CN[k]}</b><span class="mist">${L.name}</span>${vPill(c.verdict)}<span class="sp"></span>` +
      (c.verdict ? `<span>经济 <span class="n ${cls(Math.round(c.diff))}">${sign(c.diff)}</span></span><span>经验 <span class="n ${cls(Math.round(c.xdiff))}">${sign(c.xdiff)}</span></span>${c.perHead ? `<span class="mist">${c.A.length} 打 ${c.B.length}，按人均算</span>` : ""}` : "") + "</header>";
    if(c.verdict) h += tug(c.pct, .4, "lg", "这一路的经济领先比例");
    if(gpL) h += `<p class="gapd"><b>差多少能赢线</b>${esc(gapText(laneGap(c, r.m, an.me, T)))}</p>`;
    c.pairs.forEach(([p, q, extra]) => {
      const dg = p && q ? at(p.g, T) - at(q.g, T) : null, dx = p && q ? at(p.x, T) - at(q.x, T) : null;
      const mid = p && q ? `<div class="d-mid">${tug(rel(at(p.g, T), at(q.g, T)), .4)}<span class="n"><span class="mist">经济</span> <span class="${cls(dg)}">${sign(dg)}</span>　<span class="mist">经验</span> <span class="${cls(dx)}">${sign(dx)}</span></span>${extra ? `<span class="mist" style="font-size:11px">和 ${esc(hname(p.hero))} 比</span>` : ""}</div>` : '<div class="d-mid mist">—</div>';
      h += `<div class="duel${p && p.slot === r.slot && !extra ? " me" : ""}">${extra ? '<div class="d-extra">多出的对手</div>' : duelSide(r, p) + duelStats(r, p)}${mid}${duelStats(r, q, true)}${duelSide(r, q, true)}</div>`;
    });
    h += "</section>";
  });
  const others = r.m.players.filter(p => ![1, 2, 3].includes(p.lane));
  if(others.length) h += `<p class="roam">在野区或游走、没有算进三路的：${others.map(p => `${p.rad === r.rad ? "我方" : "对方"}${esc(hname(p.hero))}（${T} 分钟经济 ${fmt(at(p.g, T))}）`).join("，")}</p>`;
  return h + "</div></div>";
}
function boardDetail(r){
  const m = r.m; let h = '<div class="board">';
  [r.rad, !r.rad].forEach(rad => {
    const ps = m.players.filter(p => p.rad === rad).sort((a, b) => (a.pos || 9) - (b.pos || 9)), tk = rad ? m.tkR : m.tkD;
    h += `<h4>${rad === r.rad ? "我方" : "对方"}${sideB(rad)}${rad === m.rw ? '<span class="up">胜利</span>' : '<span class="down">失败</span>'}<span class="mist" style="font-weight:400">击杀 ${tk}</span></h4>`;
    h += table("b" + (rad ? "r" : "d"), [
      {k:"h", l:"英雄", f:p => `${hcell(p.hero)}<div style="font-size:11.5px;margin-top:3px;display:flex;gap:6px;align-items:center">${posB(p.pos)}<span class="mist">${p.slot === r.slot ? "我" : esc((p.name || "匿名").slice(0, 14))}</span>${p.rank ? rankHtml(p.rank) : ""}</div>`},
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
/* 劣势局差在哪：少死 1 次、多补 10 刀以内、还是差距本身就大 */
function gapStats(P, T){
  const bad = P.filter(r => r.an && BADV(r.an.v)), out = {n:bad.length, d1:0, l10:0, big:0, lh:[]};
  bad.forEach(r => { const g = myGap(r, T); if(!g) return;
    const d1 = g.deaths === 1, l10 = !g.sup && g.lh != null && g.lh <= 10;
    if(d1) out.d1++; if(l10) out.l10++; if(!d1 && !l10 && !(!g.sup && g.lh != null && g.lh <= 15)) out.big++;
    if(!g.sup && g.lh != null) out.lh.push(g.lh); });
  out.lh.sort((a, b) => a - b); out.mid = out.lh.length ? out.lh[out.lh.length >> 1] : null;
  return out;
}
function gapPane(P){
  const st = gapStats(P, S.T); if(st.n < 3) return "";
  const row = (l, v, col) => `<div class="wl"><span>${l}</span><span class="wbar"><i style="width:${(v / st.n * 100).toFixed(1)}%;background:${col}"></i></span><span class="n" style="text-align:right">${v} 场</span></div>`;
  return `<section class="pane" style="margin-bottom:18px"><header class="ph"><h3>差多少能赢线</h3><span class="aside">${st.n} 场${MU()}劣势拉回均势需要</span></header>
    <div class="gap-g">${row("少死 1 次", st.d1, "var(--gilt)")}${row("再补 10 刀内", st.l10, "var(--river)")}${row("差距较大", st.big, "#4a6577")}</div>
    ${st.mid != null ? `<p class="mist gap-n">只靠补刀的话，一般要再补 <b class="n">${st.mid}</b> 刀</p>` : ""}</section>`;
}
