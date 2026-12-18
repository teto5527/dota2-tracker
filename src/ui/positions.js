function posHtml(filteredRows){
  const rows = tempoRows(filteredRows);
  const selected = rows.find(r=>r.id===S.tempoMatch) || rows.find(r=>r.m?.parsed) || rows[0];
  if(!selected) return '<div class="empty">没有比赛</div>';
  const index = rows.indexOf(selected);
  const frames = TS.map(t=>tempoFrame(selected,t));
  const current = frames[TS.indexOf(S.T)];
  const options = rows.map((r,i)=>{
    const date = new Date(r.start*1000).toLocaleString("zh-CN",{month:"numeric",day:"numeric",hour:"2-digit",minute:"2-digit"});
    return `<option value="${i}" ${r===selected?"selected":""}>#${i+1} · ${date} · ${esc(hname(r.hero))} · ${r.win?"胜":"负"} · ${dur(r.dur)}${r.m?.parsed?"":" · 未解析"}</option>`;
  });
  const periods = ["0–10 分钟","10–20 分钟","全局"];
  const label = periods[TS.indexOf(S.T)];
  const rateLabel = selected.m?.src==="stratz" && S.T!==ALL ? "净值/分" : "GPM";
  const team = entry => entry.player.rad===selected.rad ? "己方" : "敌方";
  const name = entry => esc(hname(entry.player.hero));
  const cards = frames.map(({leader,note},i)=>{
    const w = leader?.window;
    return `<button type="button" data-t="${TS[i]}" aria-pressed="${TS[i]===S.T}">
      <small>${periods[i]}</small>
      ${leader ? `<div class="pace-face">${himg(leader.player.hero,"tempo-icon")}<strong>${name(leader)}</strong></div>
        <span>${team(leader)} · ${w.score.toFixed(1)} 分</span>` : `<strong>${note}</strong>`}
    </button>`;
  });
  function leaders(key,title){
    const max=current.best?.[key];
    if(!Number.isFinite(max)) return "";
    const top=current.pairs.flatMap(p=>[p.ally,p.enemy]).filter(p=>p?.window[key]===max);
    return `<div class="pace-best"><small>${title} 最高</small><b>${fmt(max)}</b><span>${top.length>1 ? top.length+" 人并列" : team(top[0])+" · "+name(top[0])}</span></div>`;
  }
  function spotlight(){
    if(!current.pairs.length) return "";
    const lead=current.leader, w=lead?.window;
    const reason = lead ? [
      w.gpm===current.best.gpm ? rateLabel+" 第一" : "",
      w.xpm===current.best.xpm ? "XPM 第一" : "",
      w.d===0 && w.k>=2 ? w.k+" 杀零阵亡" : w.k+" 杀 "+w.d+" 死",
      w.cross>0 ? "跨路 "+w.cross+" 杀 · "+[...new Set(w.victims)].map(id=>esc(hname(id))).join("、") : ""
    ].filter(Boolean).join("　") : "";
    return `<div class="pace-focus">
      <div class="pace-main"><small>${label} · 节奏掌握者</small>
      ${lead ? `<b>${team(lead)} · ${name(lead)}</b><span>${reason}</span>` : `<b>${current.note}</b>`}</div>
      ${leaders("gpm",rateLabel)}${leaders("xpm","XPM")}
    </div>
    ${current.ranked ? `<div class="pace-rank">${current.ranked.slice(0,3).map((p,i)=>`
      <div><small>0${i+1}　${team(p)}</small><b>${name(p)}</b><span>${p.window.score.toFixed(1)}</span>
      <i style="--rate:${p.window.score}%;--side:var(--${p.player.rad===selected.rad?"jade":"ember"})"></i></div>`).join("")}</div>` : ""}
    ${!current.crossKnown ? '<small class="pace-hint">击杀目标或开局分路记录不完整，本时段不计跨路加分。</small>' : ""}`;
  }
  function playerCell(p){
    if(!p) return '<div class="tempo-person">无位置数据</div>';
    const hero = p.player.hero, w=p.window;
    const rate = key => Number.isFinite(w[key]) ? `<b class="${w[key]===current.best?.[key]?"pace-first":""}">${fmt(w[key])}</b>` : "—";
    const value = v=>Number.isFinite(v)?v:"—";
    return `<div class="tempo-person ${current.leader===p?"pacesetter":""}">
      <div class="tempo-name">${himg(hero,"tempo-icon")}<div><b>${esc(hname(hero))}${p.player.slot===selected.slot?" · 我":""}</b>
      <small>${p.player.positionConfidence==="low"?"位置待确认 · ":""}${esc(p.player.name || "匿名玩家")}</small></div></div>
      <span><small>K / D / A</small>${[p.k,p.d,p.a].map(value).join(" / ")}</span>
      <span><small>经济</small>${p.gold==null?"—":fmt(p.gold)}</span>
      <span><small>等级</small>${p.estimated && p.level?"≈":""}${value(p.level)}</span>
      <strong><small>对位分</small>${p.rating==null?"—":p.rating.toFixed(2)}</strong>
      <div class="pace-line"><span>${rateLabel} ${rate("gpm")}</span><span>XPM ${rate("xpm")}</span>
      <span>击杀 / 死亡　${value(w.k)} / ${value(w.d)}</span><span>跨路杀 ${value(w.cross)}</span>
      <b>节奏 ${w.score?.toFixed(1) ?? "—"}</b></div></div>`;
  }
  const duels = current.pairs.map(({ally,enemy,pos})=>{
    const gap = difference(ally?.gold,enemy?.gold);
    return `<div class="tempo-duel">${playerCell(ally)}
      <div class="tempo-gap"><b>${pos} 号位</b><span>${gap==null?"—":dv(gap)}</span></div>${playerCell(enemy)}</div>`;
  });
  return `<section class="pane tempo-board">
    <header class="ph"><h3>位置对比</h3><span class="aside">最近 ${rows.length} 场 · ${rows.filter(r=>r.m?.parsed).length} 场有详情</span></header>
    <div class="tempo-picker">
      <button type="button" data-move="-1" ${index===0?"disabled":""}>较新</button>
      <select aria-label="选择比赛" id="tempo-list">${options.join("")}</select>
      <button type="button" data-move="1" ${index===rows.length-1?"disabled":""}>较早</button>
    </div>
    <div class="tempo-caption">节奏变化<small>比赛 #${esc(selected.id)}</small></div>
    <div class="tempo-cards">${cards.join("")}</div>
    ${spotlight()}
    <div class="tempo-caption"><b>己方</b><small>${tlb(S.T)} · 己方经济差</small><b>敌方</b></div>
    ${duels.length ? `<small class="pace-hint">上排为${tlb(S.T)}累计数据，下排为${label}表现。金色数字为十人最高。</small>` : ""}
    ${duels.join("") || `<div class="empty">${current.note}，请切换时间点或比赛。</div>`}
    <details><summary>评分、节奏与缺失数据说明</summary>
    同位置双方以 5 分为基准，经济占 30%、等级 20%、击杀 25%、少死 15%、助攻 10%。差距达到双方平均经济的 40%、4 级、5 次击杀、5 次死亡或 8 次助攻时，对应项计满。缺项按剩余权重计算，缺经济不评分。<br>
    节奏分独立计算。时段经济与经验增速分别占 25、20 分，按与十人最高值的比例计分。击杀占 35 分，跨路击杀额外占 20 分，分别以全场最高次数和每 10 分钟 3 杀、2 次跨路杀中的较大值为满分基准。两项均除以（1 + 每 10 分钟死亡次数）。缺少跨路记录时其余项折算为百分制。<br>
    最高分至少 35 且领先第二名至少 2 分才显示掌握者。跨路指击杀开局分路不同的敌方英雄，不代表实际击杀地点。0–10 分钟含开局前击杀，10–20 分钟只统计第 10 分钟后新增数据，全局使用整场均值。STRATZ 分时使用净资产增速。<br>
    ≈ 为经验推算等级，历史版本可能有差异。— 为缺失值，分时助攻通常仅新导入录像可用。分时经济来自数据源的经济曲线，全局取净资产。按当前筛选显示最近 50 场，未解析场次也占名额。
    </details></section>`;
}

function changeTempoMatch(index){
  const row = tempoRows(filtered())[index];
  if(!row) return;
  S.tempoMatch = row.id;
  render();
  $("tempo-list")?.focus({preventScroll:true});
}
$("out").addEventListener("change",event=>{
  if(event.target.id==="tempo-list") changeTempoMatch(event.target.selectedIndex);
});
$("out").addEventListener("click",event=>{
  const button=event.target.closest(".tempo-picker [data-move]");
  if(button) changeTempoMatch($("tempo-list").selectedIndex + Number(button.dataset.move));
});
