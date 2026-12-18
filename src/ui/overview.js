/* ---------- 渲染 ---------- */
function render(){
  const out = $("out");
  document.body.classList.toggle("has-data", S.rows.length > 0);
  document.body.dataset.view = S.tab;
  const pf = S.profile && S.profile.profile;
  $("whoName").textContent = S.acc ? (pf && pf.personaname ? pf.personaname : "玩家") + "（" + S.acc + "）" : "";
  if(!S.rows.length){ out.innerHTML = S.acc ? loadingHtml() : welcomeHtml(); return; }
  S.rows.forEach(r => r.an = analyse(r));
  const F = filtered();
  const views = {overview:overviewHtml, matches:matchesHtml, heroes:heroesHtml, pos:posHtml, lane:laneHtml, draft:draftHtml, peers:peersHtml};
  let h = profileHtml() + navHtml(F);
  if(S.tab === "overview" || S.tab === "matches" || S.tab === "pos") h += parseBanner();
  if(S.tab === "matches" || (S.tab === "overview" && S.imp.length)) h += importHtml();
  if(!F.length && S.tab !== "peers" && S.tab !== "draft") h += '<div class="empty">没有符合筛选条件的比赛。<button type="button" class="lnk" data-reset="1">清除筛选</button></div>';
  else h += views[S.tab](F);
  out.innerHTML = h;
  scrollHints(out);
  syncHash();
  if(S.cu !== S.acc && S.rows.length && S.profile){ S.cu = S.acc; countUp(out); }
}
function parseBanner(){
  const c = parseCounts(), n = S.rows.length;
  if(!n || (c.done + c.loading === n && !S.szErr)) return "";
  const fromSz = S.rows.filter(r => r.m && r.m.src === "stratz").length, fromRp = S.rows.filter(r => r.m && r.m.src === "replay").length;
  const srcLine = fromSz || fromRp ? `，其中 ${[fromSz ? fromSz + " 场来自 STRATZ" : "", fromRp ? fromRp + " 场来自本地录像" : ""].filter(Boolean).join("、")}` : "";
  const seg = [["done", "有详细数据", "#57c99f"], ["wait", "等待解析", "#62a8dc"], ["none", "未请求", "#4a6577"], ["expired", "录像过期", "#34505f"], ["bad", "解析失败", "#e5654e"]];
  return `<section class="pbn"><div class="pbn-h"><b>${c.done} / ${n} 场有详细数据${srcLine}</b>${c.wait ? `<span class="pbn-s">${c.wait} 场等待解析</span>` : ""}<span class="mist">${c.wait ? `${c.wait} 场等待 OpenDota 解析，完成后自动更新` : S.auto ? "" : "可在「设置」里打开自动请求解析"}</span></div>
    <div class="pbn-bar">${seg.map(([k, , col]) => c[k] ? `<i class="${k === "wait" ? "run" : ""}" style="width:${(c[k] / n * 100).toFixed(2)}%;background:${col}"></i>` : "").join("")}</div>
    <div class="vkey">${seg.map(([k, l, col]) => c[k] ? `<span><i style="background:${col}"></i>${l} ${c[k]}</span>` : "").join("")}</div>
    ${S.szErr ? `<p class="szerr">STRATZ 没能补充数据：${esc(S.szErr)}</p>` : ""}
    <details class="why"><summary>为什么有些比赛没有详细数据</summary><p>每分钟经济、对线这些数据要等 OpenDota 解析录像后才有。它不会主动解析大多数比赛，需要有人提交请求；解析排队通常要几分钟到一小时，录像大约两周后从 Valve 服务器删除，之后就无法再解析。也可以在「设置」里填 STRATZ token，或者在电脑上导入录像。</p></details></section>`;
}
function importHtml(){
  const jobs = S.imp;
  return `<section class="imp${jobs.length ? "" : " idle"}"><div class="imp-h"><b>导入录像</b><span>把 .dem 文件拖到页面上，或<button type="button" class="lnk" data-import="1">选择录像文件</button></span><span class="path">Steam\\steamapps\\common\\dota 2 beta\\game\\dota\\replays</span></div>
    ${jobs.length ? `<div class="jobs">${jobs.map(j => `<div class="job st-${j.st}" data-imp="${j.id}"><span class="nm">${esc(j.name)}</span>${j.st === "run" || j.st === "wait" ? `<span class="pb"><i style="width:${j.pct}%"></i></span><span class="pc">${j.st === "wait" ? "排队中" : j.pct + "%"}</span>` : `<span class="msg">${esc(j.msg)}</span>`}</div>`).join("")}${jobs.some(j => j.st === "ok" || j.st === "err") ? '<button type="button" class="lnk" data-impclear="1">清除已完成</button>' : ""}</div>` : ""}
    <p>只在本机解析，不上传。</p></section>`;
}
function welcomeHtml(){
  return `<section class="welcome">${mapSvg({off:{c:VCOL.win, dir:1}, mid:{c:VCOL.draw, me:1}, safe:{c:VCOL.stomped, dir:-1}}, {big:1, intro:1, label:"示意图"})}
    <div><h2>每一路是赢是输，<br>一张图看清</h2>
    <p>输入你的 Steam 好友 ID，查看最近比赛里上中下三路的对线结果、你和对位在 10 到 20 分钟的经济经验差距，以及英雄、位置和队友的统计。</p>
    <p class="mist">好友 ID 在游戏内个人资料页可以找到，也可以直接粘贴 OpenDota、STRATZ 或 Dotabuff 的个人页链接，或者输入玩家名搜索。查询前请在游戏设置里打开「公开比赛数据」。</p></div></section>`;
}
function loadingHtml(){
  return `<div class="loading">${mapSvg({}, {big:1})}<p>正在读取玩家 ${esc(S.acc)} 的比赛</p></div>`;
}
function profileHtml(){
  const pr = S.profile || {}, p = pr.profile, name = p && p.personaname ? p.personaname : "玩家 " + S.acc;
  const all = S.rows, n = all.length, w = all.filter(r => r.win).length;
  const career = S.wl && (S.wl.win || S.wl.lose) ? `<div class="pf-stat"><b class="n">${Math.round(S.wl.win / (S.wl.win + S.wl.lose) * 100)}<small>%</small></b><span>生涯胜率，${fmt(S.wl.win)} 胜 ${fmt(S.wl.lose)} 负</span></div>` : "";
  const rib = all.slice(0, RIB_N).reverse().map(r => { const k = Math.min(8, kdaR(r.k, r.d, r.a));
    return `<i class="${r.win ? "w" : "l"}" style="height:${(18 + 82 * k / 8).toFixed(0)}%" title="${esc(hname(r.hero))}，${r.win ? "胜" : "负"}，KDA ${kdaR(r.k, r.d, r.a).toFixed(1)}"></i>`; }).join("");
  return `<section class="prof">
    <div class="pf-id">${p && p.avatarfull ? `<img class="av" src="${esc(p.avatarfull)}" alt="" ${HIDE}>` : `<div class="av mono" aria-hidden="true">${esc([...String(name).trim()][0] || "?")}</div>`}
      <div><h2>${esc(name)}</h2><div class="pf-meta">${rankHtml(pr.rank_tier, pr.leaderboard_rank)}<span class="mist">好友 ID ${esc(S.acc)}</span>
      <span class="ext"><a href="https://www.opendota.com/players/${S.acc}" target="_blank" rel="noopener">OpenDota</a><a href="https://stratz.com/players/${S.acc}" target="_blank" rel="noopener">STRATZ</a><a href="https://www.dotabuff.com/players/${S.acc}" target="_blank" rel="noopener">Dotabuff</a><button type="button" class="lnk cpy" data-card="1" aria-label="生成战绩海报"><span class="lg">生成战绩</span>海报</button></span></div></div></div>
    <div class="pf-form"><div class="ribbon" role="img" aria-label="最近 ${Math.min(RIB_N, n)} 场胜负，右边最新，柱高为 KDA" title="右边最新，柱高为 KDA">${rib}</div><span class="mist">最近 ${Math.min(RIB_N, n)} 场</span></div>
    <div class="pf-stats"><div class="pf-stat"><b class="n">${n ? Math.round(w / n * 100) : 0}<small>%</small></b><span>最近 ${n} 场，${w} 胜 ${n - w} 负</span></div>${career}</div>
  </section>`;
}
function navHtml(F){
  const t = [["overview","概览"],["matches","比赛"],["heroes","英雄"],["pos","位置"],["lane",MU()],["draft","选人"],["peers","队友"]];
  let h = `<div class="nav"><div class="nav-in"><div class="tabs" role="tablist">${t.map(x => `<button type="button" role="tab" aria-selected="${S.tab === x[0]}" data-tab="${x[0]}" class="${S.tab === x[0] ? "on" : ""}">${x[1]}</button>`).join("")}</div><span class="sp"></span>`;
  const noF = S.tab === "peers" || S.tab === "draft";
  if(!noF){ const nf = ["hero", "pos", "res", "lane"].filter(k => S.f[k]).length;
    h += `<button type="button" class="fbtn${S.fOpen ? " on" : ""}" data-ftoggle="1" aria-expanded="${S.fOpen}">筛选${nf ? `<b>${nf}</b>` : ""}</button>`; }
  if(!noF) h += `<div class="seg" role="group" aria-label="对比的时间点">${TS.map(x => `<button type="button" data-t="${x}" aria-pressed="${S.T === x}" class="${S.T === x ? "on" : ""}" title="${S.tab === "pos" ? "按相同位置比较" : x === 10 ? "对线期，按分路比较" : x === ALL ? "整场比赛结束时，按位置比较" : "前期，按位置比较"}">${tlb(x)}</button>`).join("")}</div>`;
  h += "</div>";
  if(!noF){
    const hs = [...groupBy(S.rows, r => r.hero)].sort((a, b) => b[1].length - a[1].length);
    const sel = (k, label, opts) => `<select data-f="${k}" aria-label="${label}">${opts.map(o => `<option value="${o[0]}"${String(S.f[k]) === String(o[0]) ? " selected" : ""}>${o[1]}</option>`).join("")}</select>`;
    const any = S.f.hero || S.f.pos || S.f.res || S.f.lane;
    h += `<div class="filters${S.fOpen ? " open" : ""}">${sel("hero", "英雄", [["", "所有英雄"]].concat(hs.map(([id, rs]) => [id, hname(id) + "（" + rs.length + "）"])))}
      ${sel("pos", "位置", [["", "所有位置"], [1, "1号位"], [2, "2号位"], [3, "3号位"], [4, "4号位"], [5, "5号位"]])}
      ${sel("res", "胜负", [["", "胜负不限"], ["w", "只看胜场"], ["l", "只看负场"]])}
      ${sel("lane", MU() + "结果", [["", MU() + "结果不限"], ["good", MU() + "占优"], ["draw", MU() + "均势"], ["bad", MU() + "落后"]])}
      ${any ? '<button type="button" class="lnk" data-reset="1">清除筛选</button>' : ""}<span class="count">${F.length} 场</span><span class="sp"></span>
      <details class="thr"><summary>判定阈值</summary><div class="in">优势 <input type="number" min="1" max="50" data-set="win" value="${S.win}" aria-label="优势阈值">% 碾压 <input type="number" min="2" max="80" data-set="stomp" value="${S.stomp}" aria-label="碾压阈值">%<small class="mist thr-n">经济和经验领先比例的平均值</small></div></details></div>`;
  }
  return h + "</div>";
}

/* 概览 */
function overviewHtml(F){
  const A = agg(F), T = S.T, P = A.P;
  if(!P.length) return `<div class="empty stackp">这些比赛还没有详细数据。${S.loading ? "正在读取，稍等片刻。" : "可以在「比赛」页对未解析的比赛点「请求解析」或导入录像。"}</div>` + recordRow(A, F);
  let left;
  if(laneMode()){
    const R = roleAgg(P);
    const intro = !S.intro; if(intro) S.intro = true;
    const most = Math.max(...ROLES.map(j => R[j].my.length));
    const st = {}; ROLES.forEach(k => { const x = R[k]; st[k] = {c:netColor(x.net), me:x.my.length > 0 && x.my.length === most, t:bad(x.d) ? "" : sign(x.d), dir:x.net == null ? 0 : x.net >= .12 ? 1 : x.net <= -.12 ? -1 : 0}; });
    left = `<div><header class="ph"><h3 class="big">我方三路</h3><span class="aside">${T} 分钟，${P.length} 场</span></header>
    <div class="mapwrap">${mapSvg(st, {big:1, intro, label:`我方三路 ${T} 分钟对线结果汇总`})}<div>${ROLES.map(k => { const x = R[k];
      return `<div class="lrow"><div class="lr-h"><b>${ROLE_CN[k]}</b><span class="mist">${x.n} 场</span><span class="n ${cls(Math.round(x.d || 0))}" title="平均经济差">${sign(x.d)}</span></div>${stackBar(x.vc)}
        <div class="lr-f"><span>占优 <b>${pct100(x.good)}</b></span><span>经验 <b>${sign(x.x)}</b></span><span>我走这路 <b>${x.my.length}</b> 场${x.my.length ? `，占优 <b>${pct100(x.lg)}</b>` : ""}</span></div></div>`; }).join("")}</div></div>
    <div class="foot">${vKey()}</div></div>`;
  }else{
    const R = posAgg(P), most = Math.max(...[1, 2, 3, 4, 5].map(k => R[k].my.length));
    const mine = most ? [1, 2, 3, 4, 5].find(k => R[k].my.length === most) : null;
    const pcA = {}; [1, 2, 3, 4, 5].forEach(k => pcA[k] = {pct:R[k].pct, diff:R[k].d, col:netColor(R[k].net)});
    left = `<div><header class="ph"><h3 class="big">五个位置对位</h3><span class="aside">${tl(T)}，${P.length} 场</span></header>
    <div class="mapwrap">${posGlyph(pcA, mine, {big:1, tall:1, scale:Math.max(.06, ...[1, 2, 3, 4, 5].map(k => Math.abs(pcA[k].pct || 0))), label:`五个位置 ${tl(T)} 对位结果汇总`})}<div class="lrows5">${[1, 2, 3, 4, 5].map(k => { const x = R[k];
      return `<div class="lrow"><div class="lr-h">${posB(k)}<span class="mist">${x.n} 场</span><span class="n ${cls(Math.round(x.d || 0))}" title="平均经济差">${sign(x.d)}</span></div>${stackBar(x.vc)}
        <div class="lr-f"><span>占优 <b>${pct100(x.good)}</b></span><span>经验 <b>${sign(x.x)}</b></span><span>我打这个位置 <b>${x.my.length}</b> 场${x.my.length ? `，占优 <b>${pct100(x.lg)}</b>` : ""}</span></div></div>`; }).join("")}</div></div>
    <div class="foot">${vKey()}<span><i class="gbox"></i>我最常打的位置</span></div></div>`;
  }
  const opp = P.filter(r => r.an.opp);
  const mA = f => avg(opp.map(r => f(r.an.me, r))), oA = f => avg(opp.map(r => f(r.an.opp, r)));
  const mets = [["经济", (p, r) => vG(r.m, p, T)], ["经验", (p, r) => vX(r.m, p, T)], ["正补", (p, r) => vLH(r.m, p, T)], ["反补", (p, r) => vDN(r.m, p, T)],
    ["击杀", (p, r) => vK(r.m, p, T), 1], ["死亡", (p, r) => vD(r.m, p, T), 1, 1]].concat(T === ALL ? [["助攻", p => p.a, 1]] : []);
  const right = `<div><header class="ph"><h3 class="big">我和对位</h3><span class="aside">${tl(T)}，${opp.length} 场平均</span></header>
    ${opp.length ? `<div class="vs-head"><span></span><span>我</span><span></span><span>对位</span></div>${mets.map(([l, f, dec, inv]) => { const a = mA(f), b = oA(f), v = rel(a, b);
      const fm = x => bad(x) ? "—" : dec ? x.toFixed(1) : fmt(x), same = fm(a) === fm(b);
      return `<div class="vsr"><label>${l}</label><span class="n a">${fm(a)}</span>${tug(same ? 0 : inv ? (v == null ? null : -v) : v, .2, "", l + (inv ? "，越少越好" : ""))}<span class="n mist">${fm(b)}</span></div>`; }).join("")}
    <div class="vs-sum"><div><b class="n ${A.laneGood >= .5 ? "up" : "down"}">${pct100(A.laneGood)}</b><span>${MU()}占优</span></div><div><b class="n ${cls(Math.round(A.oppG || 0))}">${sign(A.oppG)}</b><span>经济差（我减对位）</span></div><div><b class="n ${cls(Math.round(A.oppX || 0))}">${sign(A.oppX)}</b><span>经验差（我减对位）</span></div></div>` : '<p class="mist">没有找到对位</p>'}</div>`;
  return tiltHtml() + insightsHtml(F) + `<section class="band">${left}${right}</section>` + recordRow(A, F) + trendPane(F) + statePane(F) +
    `<section class="pane stackp"><header class="ph"><h3>${laneMode() ? "我所在路的经济差" : "我和对位的经济差"}</h3><span class="aside">${tl(T)}</span></header>${trendSvg(F.slice().reverse())}</section>`;
}
