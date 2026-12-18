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
  const cards = frames.map(({leader,note},i)=>{
    const ally = leader && leader.player.rad === selected.rad;
    return `<button type="button" data-t="${TS[i]}" aria-pressed="${TS[i]===S.T}">
      <small>${tlb(TS[i])} · ${leader?(ally?"己方":"敌方"):"节奏"}</small>
      ${leader ? `${himg(leader.player.hero,"tempo-icon")}<strong>${esc(hname(leader.player.hero))}</strong>
      <span>${leader.rating.toFixed(2)} · ${leader.reasons.join("、")}领先</span>` : `<strong>${note}</strong>`}
    </button>`;
  });
  function playerCell(p){
    if(!p) return '<div class="tempo-person">无位置数据</div>';
    const hero = p.player.hero;
    const value = v=>Number.isFinite(v)?v:"—";
    return `<div class="tempo-person ${current.leader===p?"pacesetter":""}">
      <div class="tempo-name">${himg(hero,"tempo-icon")}<div><b>${esc(hname(hero))}${p.player.slot===selected.slot?" · 我":""}</b>
      <small>${esc(p.player.name || "匿名玩家")}</small></div></div>
      <span><small>K / D / A</small>${[p.k,p.d,p.a].map(value).join(" / ")}</span>
      <span><small>经济</small>${p.gold==null?"—":fmt(p.gold)}</span>
      <span><small>等级</small>${p.estimated && p.level?"≈":""}${value(p.level)}</span>
      <strong><small>评分</small>${p.rating==null?"—":p.rating.toFixed(2)}</strong></div>`;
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
    <div class="tempo-caption">谁在掌握节奏？<small>比赛 #${esc(selected.id)}</small></div>
    <div class="tempo-cards">${cards.join("")}</div>
    <div class="tempo-caption"><b>己方</b><small>${tlb(S.T)} · 己方经济差</small><b>敌方</b></div>
    ${duels.join("") || `<div class="empty">${current.note}，请切换时间点或比赛。</div>`}
    <details><summary>评分、节奏与缺失数据说明</summary>
    同位置双方以 5 分为基准，经济占 30%、等级 20%、击杀 25%、少死 15%、助攻 10%。差距达到双方平均经济的 40%、4 级、5 次击杀、5 次死亡或 8 次助攻时，对应项计满。缺项按剩余权重计算，缺经济不评分。<br>
    十人均有评分和击杀、死亡数据，最高分达到 6 且领先第二名至少 0.30，才标记节奏英雄。该指标反映截至该时点的对位优势，未计入推塔、视野和控图。位置可能由分路及经济推断。<br>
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
