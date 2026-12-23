function personalReportHtml(rows){
  const metrics=personalReport(rows,currentRules());
  const names=["胜率","平均评分","胜方 MVP","本人背锅","10′ 对线优势率"];
  const compare=metrics.some(m=>m.delta!=null);
  return `<section class="personal-report pane"><header class="ph"><h3>个人表现</h3>
    <span class="aside"><span>最近场次</span> · ${Math.min(OVERVIEW_WINDOW,rows.length)}${compare?" · <span>对比此前 25 场</span>":""}</span></header>
    <div class="report-grid">${metrics.map(({n,value,delta},i)=>{
      const rate=i===0||i===4;
      const text=value==null?"—":i===1?value.toFixed(1):rate?Math.round(value)+"%":String(value);
      const change=delta==null?"":`<span class="n ${cls(i===3?-delta:delta)}">${delta>0?"+":""}${delta}${rate?" <span>百分点</span>":""}</span>`;
      return `<div><span>${names[i]}</span><div><b class="n">${text}</b>${change}</div>
        <small><span>有效场次</span> ${n}/${Math.min(rows.length,OVERVIEW_WINDOW)}</small></div>`;
    }).join("")}</div></section>`;
}

function overviewHtml(F){
  const A = agg(F), T = S.T, P = A.P;
  if(!P.length) return personalReportHtml(F) + recentGames(F) + `<div class="empty stackp">这些比赛还没有详细数据。${S.loading ? "正在读取，稍等片刻。" : "可以在「比赛」页对未解析的比赛点「请求解析」或导入录像。"}</div>` + recordRow(A, F);
  let left;
  if(laneMode()){
    const R = roleAgg(P);
    const intro = !S.intro; if(intro) S.intro = true;
    const most = Math.max(...ROLES.map(j => R[j].my.length));
    const st = {}; ROLES.forEach(k => { const x = R[k]; st[k] = {c:netColor(x.net), me:x.my.length > 0 && x.my.length === most, t:bad(x.d) ? "" : sign(x.d), dir:x.net == null ? 0 : x.net >= .12 ? 1 : x.net <= -.12 ? -1 : 0}; });
    left = `<div><header class="ph"><h3 class="big">我方三路</h3><span class="aside">${T} 分钟，${P.length} 场</span></header>
    <div class="mapwrap">${mapSvg(st, {big:1, intro, label:`我方三路 ${T} 分钟对线结果汇总`})}<div>${ROLES.map(k => { const x = R[k];
      return `<div class="lrow"><div class="lr-h"><b>${ROLE_CN[k]}</b><span class="mist">${x.n} 场</span><span class="n ${cls(Math.round(x.d || 0))}" title="平均经济差">${sign(x.d)}</span></div>${stackBar(x.vc)}
        <div class="lr-f"><span>占优 <b>${pct100(x.good)}</b></span><span>经验 <b>${sign(x.x)}</b></span><span>我 <b>${x.my.length}</b> 场${x.my.length ? `，占优 <b>${pct100(x.lg)}</b>` : ""}</span></div></div>`; }).join("")}</div></div>
    <div class="foot">${vKey()}</div></div>`;
  }else{
    const R = posAgg(P), most = Math.max(...[1, 2, 3, 4, 5].map(k => R[k].my.length));
    const mine = most ? [1, 2, 3, 4, 5].find(k => R[k].my.length === most) : null;
    const pcA = {}; [1, 2, 3, 4, 5].forEach(k => pcA[k] = {pct:R[k].pct, diff:R[k].d, col:netColor(R[k].net)});
    left = `<div><header class="ph"><h3 class="big">各位置对比</h3><span class="aside">${tl(T)}，${P.length} 场</span></header>
    <div class="mapwrap">${posGlyph(pcA, mine, {big:1, tall:1, scale:Math.max(.06, ...[1, 2, 3, 4, 5].map(k => Math.abs(pcA[k].pct || 0))), label:`五个位置 ${tl(T)} 对位结果汇总`})}<div class="lrows5">${[1, 2, 3, 4, 5].map(k => { const x = R[k];
      return `<div class="lrow"><div class="lr-h">${posB(k)}<span class="mist">${x.n} 场</span><span class="n ${cls(Math.round(x.d || 0))}" title="平均经济差">${sign(x.d)}</span></div>${stackBar(x.vc)}
        <div class="lr-f"><span>占优 <b>${pct100(x.good)}</b></span><span>经验 <b>${sign(x.x)}</b></span><span>我 <b>${x.my.length}</b> 场${x.my.length ? `，占优 <b>${pct100(x.lg)}</b>` : ""}</span></div></div>`; }).join("")}</div></div>
    <div class="foot">${vKey()}<span><i class="gbox"></i>常用位置</span></div></div>`;
  }
  const opp = P.filter(r => r.an.opp);
  const mA = f => avg(opp.map(r => f(r.an.me, r))), oA = f => avg(opp.map(r => f(r.an.opp, r)));
  const mets = [["经济", (p, r) => vG(r.m, p, T)], ["经验", (p, r) => vX(r.m, p, T)], ["正补", (p, r) => vLH(r.m, p, T)], ["反补", (p, r) => vDN(r.m, p, T)],
    ["击杀", (p, r) => vK(r.m, p, T), 1], ["死亡", (p, r) => vD(r.m, p, T), 1, 1]].concat(T === ALL ? [["助攻", p => p.a, 1]] : []);
  const right = `<div><header class="ph"><h3 class="big">个人对位</h3><span class="aside">${tl(T)}，${opp.length} 场平均</span></header>
    ${opp.length ? `<div class="vs-head"><span></span><span>我</span><span></span><span>对位</span></div>${mets.map(([l, f, dec, inv]) => { const a = mA(f), b = oA(f), v = rel(a, b);
      const fm = x => bad(x) ? "—" : dec ? x.toFixed(1) : fmt(x), same = fm(a) === fm(b);
      return `<div class="vsr"><label>${l}</label><span class="n a">${fm(a)}</span>${tug(same ? 0 : inv ? (v == null ? null : -v) : v, .2, "", l + (inv ? "，越少越好" : ""))}<span class="n mist">${fm(b)}</span></div>`; }).join("")}
    <div class="vs-sum"><div><b class="n ${A.laneGood >= .5 ? "up" : "down"}">${pct100(A.laneGood)}</b><span>${MU()}占优</span></div><div><b class="n ${cls(Math.round(A.oppG || 0))}">${sign(A.oppG)}</b><span>经济差（我减对位）</span></div><div><b class="n ${cls(Math.round(A.oppX || 0))}">${sign(A.oppX)}</b><span>经验差（我减对位）</span></div></div>` : '<p class="mist">没有找到对位</p>'}</div>`;
  return personalReportHtml(F) + tiltHtml() + insightsHtml(F) + recentGames(F) + `<section class="band">${left}${right}</section>` + recordRow(A, F) + trendPane(F) + statePane(F) +
    `<section class="pane stackp"><header class="ph"><h3>${laneMode() ? "分路经济差" : "对位经济差"}</h3><span class="aside">${tl(T)}</span></header>${trendSvg(F.slice().reverse())}</section>`;
}
