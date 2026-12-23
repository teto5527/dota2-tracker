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
  const t = [["overview","概览"],["matches","比赛"],["heroes","英雄"],["pos","复盘"],["lane",MU()],["draft","选人"],["peers","队友"]];
  let h = `<div class="nav"><div class="nav-in"><div class="tabs" role="tablist">${t.map(x => `<button type="button" role="tab" aria-selected="${S.tab === x[0]}" data-tab="${x[0]}" class="${S.tab === x[0] ? "on" : ""}">${x[1]}</button>`).join("")}</div><span class="sp"></span>`;
  const noF = S.tab === "peers" || S.tab === "draft";
  if(!noF){ const nf = ["hero", "pos", "res", "lane", "review"].filter(k => S.f[k]).length;
    h += `<button type="button" class="fbtn${S.fOpen ? " on" : ""}" data-ftoggle="1" aria-expanded="${S.fOpen}">筛选${nf ? `<b>${nf}</b>` : ""}</button>`; }
  if(!noF && S.tab!=="pos") h += `<div class="seg" role="group" aria-label="对比的时间点">${TS.map(x => `<button type="button" data-t="${x}" aria-pressed="${S.T === x}" class="${S.T === x ? "on" : ""}" title="${x === 10 ? "对线期，按分路比较" : x === ALL ? "整场比赛结束时，按位置比较" : "前期，按位置比较"}">${tlb(x)}</button>`).join("")}</div>`;
  h += "</div>";
  if(!noF){
    const hs = [...groupBy(S.rows, r => r.hero)].sort((a, b) => b[1].length - a[1].length);
    const sel = (k, label, opts) => `<select data-f="${k}" aria-label="${label}">${opts.map(o => `<option value="${o[0]}"${String(S.f[k]) === String(o[0]) ? " selected" : ""}>${o[1]}</option>`).join("")}</select>`;
    const any = S.f.hero || S.f.pos || S.f.res || S.f.lane || S.f.review;
    h += `<div class="filters${S.fOpen ? " open" : ""}">${sel("hero", "英雄", [["", "所有英雄"]].concat(hs.map(([id, rs]) => [id, hname(id) + "（" + rs.length + "）"])))}
      ${sel("pos", "位置", [["", "所有位置"], [1, "1号位"], [2, "2号位"], [3, "3号位"], [4, "4号位"], [5, "5号位"]])}
      ${sel("res", "胜负", [["", "胜负不限"], ["w", "只看胜场"], ["l", "只看负场"]])}
      ${sel("lane", MU() + "结果", [["", MU() + "结果不限"], ["good", MU() + "占优"], ["draw", MU() + "均势"], ["bad", MU() + "落后"]])}
      ${S.tab==="matches" || S.f.review ? sel("review","全局复盘筛选",[
        ["","复盘不限"],["mvp","我是 MVP"],["self","我是背锅位"],["ally","队友背锅位"],
        ["enemy","对方背锅位"],["comeback","逆风翻盘"],["thrown","优势被翻盘"]]) : ""}
      ${any ? '<button type="button" class="lnk" data-reset="1">清除筛选</button>' : ""}<span class="count">${F.length} 场</span><span class="sp"></span>
      ${["comeback","thrown"].includes(S.f.review)?'<small class="mist">胜方连续三个整分钟达到逆风门槛，翻盘筛选最低要求落后 5,000 经济</small>':""}
      <details class="thr"><summary>判定阈值</summary><div class="in">优势 <input type="number" min="1" max="50" data-set="win" value="${S.win}" aria-label="优势阈值">% 碾压 <input type="number" min="2" max="80" data-set="stomp" value="${S.stomp}" aria-label="碾压阈值">%<small class="mist thr-n">经济和经验领先比例的平均值</small></div></details></div>`;
  }
  return h + "</div>";
}

/* 概览 */
