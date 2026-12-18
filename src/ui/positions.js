function posHtml(filteredRows){
  const rows = tempoRows(filteredRows);
  const selected = rows.find(r=>r.id===S.tempoMatch) || rows.find(r=>r.m?.parsed) || rows[0];
  if(!selected) return '<div class="empty">没有比赛</div>';
  const index = rows.indexOf(selected);
  const frames = [tempoFrame(selected,10),tempoFrame(selected,20)];
  frames.push(tempoFrame(selected,ALL,frames));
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
  const cards = frames.map(({leader,note,pressure,pressureNote},i)=>{
    const w = leader?.window;
    return `<button type="button" data-t="${TS[i]}" aria-pressed="${TS[i]===S.T}">
      <small>${periods[i]}</small>
      ${leader ? `<div class="pace-face">${himg(leader.player.hero,"tempo-icon")}<strong>${name(leader)}</strong></div>
        <span>${team(leader)} · ${w.score.toFixed(1)} 分</span>` : `<strong>${note}</strong>`}
      <small class="pressure-chip">${pressure?.provisional?"疑似背锅位":"背锅位"} · ${pressure ? name(pressure.entry) : (pressureNote || "—")}</small>
    </button>`;
  });
  function leaders(key,title){
    const max=current.best?.[key];
    if(!Number.isFinite(max)) return "";
    const top=current.pairs.flatMap(p=>[p.ally,p.enemy]).filter(p=>p?.window[key]===max);
    return `<div class="pace-best"><small>${title} 最高</small><b>${fmt(max)}</b><span>${top.length>1 ? top.length+" 人并列" : team(top[0])+" · "+name(top[0])}</span></div>`;
  }
  function gankLabel(w){
    if(w.cross==null || (w.partial && w.cross===0)) return "—";
    return (w.partial?"≥":"")+w.cross;
  }
  function gankTargets(w){
    const counts = new Map();
    for(const id of w.victims) counts.set(id,(counts.get(id)||0)+1);
    return [...counts].map(([id,n])=>esc(hname(id))+(n>1?" ×"+n:"")).join("、");
  }
  function pressurePanel(){
    const pick=current.pressure;
    if(!pick) return `<div class="pressure-box"><small>背锅位</small><b>${current.pressureNote || "数据不足"}</b></div>`;
    const {entry,rival,provisional}=pick, w=entry.window, v=rival.window;
    if(pick.history){
      const won = entry.player.rad===selected.rad ? selected.win : !selected.win;
      return `<div class="pressure-box">
        <small>全局 · ${provisional?"疑似背锅位":"背锅位"} · ${won?"胜方":"负方"}</small>
        <b>${team(entry)} · ${name(entry)} · ${entry.player.pos} 号位</b>
        <span>前中期持续受压 · 对位 ${name(rival)}</span>
        ${pick.history.map(({own,opp},i)=>`<span>${periods[i]}　${own.k}/${own.d}/${own.a ?? "?"}　节奏分 ${own.score.toFixed(1)} 对 ${opp.score.toFixed(1)}</span>`).join("")}
        <span>20 分钟后　本人 ${pick.ownLate.k} 杀 ${pick.ownLate.d} 死，队友 ${name(pick.teammate.entry)} ${pick.teammate.late.k} 杀 ${pick.teammate.late.d} 死</span>
      </div>`;
    }
    return `<div class="pressure-box">
      <small>${label} · ${provisional?"疑似背锅位":"背锅位"}</small>
      <b>${team(entry)} · ${name(entry)} · ${entry.player.pos} 号位</b>
      <span>0 杀 / ${w.d} 死 / ${provisional?"助攻未知":"0 助"}　对位 ${name(rival)} 拿下 ${v.k} 杀</span>
      <span>${rateLabel} ${fmt(w.gpm)} 对 ${fmt(v.gpm)}　XPM ${fmt(w.xpm)} 对 ${fmt(v.xpm)}</span>
    </div>`;
  }
  function spotlight(){
    if(!current.pairs.length) return "";
    const lead=current.leader, w=lead?.window;
    const reason = lead ? [
      w.gpm===current.best.gpm ? rateLabel+" 第一" : "",
      w.xpm===current.best.xpm ? "XPM 第一" : "",
      w.d===0 && w.k>=2 ? w.k+" 杀零阵亡" : w.k+" 杀 "+w.d+" 死",
      w.cross>0 ? "Gank 成功 "+gankLabel(w)+" 次 · "+gankTargets(w) : ""
    ].filter(Boolean).join("　") : "";
    return `<div class="pace-focus">
      <div class="pace-main"><small>${label} · 节奏掌控者</small>
      ${lead ? `<b>${team(lead)} · ${name(lead)}</b><span>${reason}</span>` : `<b>${current.note}</b>`}</div>
      ${pressurePanel()}
      ${leaders("gpm",rateLabel)}${leaders("xpm","XPM")}
    </div>
    ${current.ranked ? `<div class="pace-rank">${current.ranked.slice(0,3).map((p,i)=>`
      <div><small>0${i+1}　${team(p)}</small><b>${name(p)}</b><span>${p.window.score.toFixed(1)}</span>
      <i style="--rate:${p.window.score}%;--side:var(--${p.player.rad===selected.rad?"jade":"ember"})"></i></div>`).join("")}</div>` : ""}
    <small class="pace-hint">Gank 成功按参与击杀估算，击杀和助攻等权。≥ 表示部分助攻无法匹配目标，仅列出已识别次数。</small>
    ${!current.crossKnown ? '<small class="pace-hint">击杀目标或分路不全，本时段所有人都不计 Gank 加分。</small>' : ""}`;
  }
  function playerCell(p){
    if(!p) return '<div class="tempo-person">无位置数据</div>';
    const hero = p.player.hero, w=p.window;
    const rate = key => Number.isFinite(w[key]) ? `<b class="${w[key]===current.best?.[key]?"pace-first":""}">${fmt(w[key])}</b>` : "—";
    const value = v=>Number.isFinite(v)?v:"—";
    return `<div class="tempo-person ${current.leader===p?"pacesetter":current.pressure?.entry===p?"under-pressure":""}">
      <div class="tempo-name">${himg(hero,"tempo-icon")}<div><b>${esc(hname(hero))}${p.player.slot===selected.slot?" · 我":""}</b>
      <small>${p.player.positionConfidence==="low"?"位置待确认 · ":""}${esc(p.player.name || "匿名玩家")}</small></div></div>
      <span><small>K / D / A</small>${[p.k,p.d,p.a].map(value).join(" / ")}</span>
      <span><small>经济</small>${p.gold==null?"—":fmt(p.gold)}</span>
      <span><small>等级</small>${p.estimated && p.level?"≈":""}${value(p.level)}</span>
      <strong><small>对位分</small>${p.rating==null?"—":p.rating.toFixed(2)}</strong>
      <div class="pace-line"><span>${rateLabel} ${rate("gpm")}</span><span>XPM ${rate("xpm")}</span>
      <span>时段 K/D/A　${value(w.k)} / ${value(w.d)} / ${value(w.a)}</span><div class="gank-line"><b>Gank 成功 ${gankLabel(w)}</b>
        <span>击杀 ${value(w.gankKills)} · 助攻 ${w.partial && w.gankAssists?"≥":""}${value(w.gankAssists)}</span>
        ${w.victims.length ? `<span class="gank-targets">目标　${gankTargets(w)}</span>` : ""}</div>
      <b>节奏分 ${w.score?.toFixed(1) ?? "—"}</b></div></div>`;
  }
  const duels = current.pairs.map(({ally,enemy,pos})=>{
    const gap = difference(ally?.gold,enemy?.gold);
    return `<div class="tempo-duel">${playerCell(ally)}
      <div class="tempo-gap"><b>${pos} 号位</b><span>${gap==null?"—":dv(gap)}</span></div>${playerCell(enemy)}</div>`;
  });
  return `<section class="pane tempo-board">
    <header class="ph"><h3>位置对比</h3><span class="aside">最近 ${rows.length} 场 · ${rows.filter(r=>r.m?.parsed).length} 场有详情</span></header>
    <div class="tempo-picker">
      <button type="button" data-move="-1" ${index===0?"disabled":""}>上一场</button>
      <select aria-label="选择比赛" id="tempo-list">${options.join("")}</select>
      <button type="button" data-move="1" ${index===rows.length-1?"disabled":""}>下一场</button>
    </div>
    <div class="tempo-caption">节奏掌控者与背锅位<small>比赛 #${esc(selected.id)}</small></div>
    <div class="tempo-cards">${cards.join("")}</div>
    ${spotlight()}
    <div class="tempo-caption"><b>己方</b><small>${tlb(S.T)} · 己方经济差</small><b>敌方</b></div>
    ${duels.length ? `<small class="pace-hint">上排为${tlb(S.T)}累计数据，下排为${label}表现。金色 GPM、XPM 为十人最高。</small>` : ""}
    ${duels.join("") || `<div class="empty">${current.note}，请切换时间点或比赛。</div>`}
    <details><summary>评分、节奏与缺失数据说明</summary>
    同位置双方以 5 分为基准，经济占 30%、等级 20%、击杀 25%、少死 15%、助攻 10%。差距达到双方平均经济的 40%、4 级、5 次击杀、5 次死亡或 8 次助攻时，对应项计满。缺项按剩余权重计算，缺经济不评分。<br>
    节奏分独立计算。时段经济与经验增速分别占 25、20 分，按与十人最高值的比例计分。击杀占 35 分，Gank 参与额外占 20 分，分别以全场最高次数和每 10 分钟 3 杀、2 次成功 Gank中的较大值为满分基准。两项均除以（1 + 每 10 分钟死亡次数）。无法比较 Gank 时，其余项折算为百分制。<br>
    最高分至少 35 且领先第二名至少 2 分才标出带节奏的英雄。<br>
    Gank 成功按参与击杀其他路的敌方英雄估算。击杀和助攻在 Gank 项等权，同一玩家对同一次击杀只计一次。按开局分路判断，无法区分主动游走、反蹲或团战。新导入录像用助攻数变化匹配唯一的队友击杀，无法定位目标的助攻不加分。<br>0–10 分钟含开局前击杀，10–20 分钟只统计第 10 分钟后新增数据，全局使用整场均值。STRATZ 分时使用净资产增速。<br>
    全局还会回看前两个时段，不因赢下比赛或后期补到助攻而清除前期表现。前 10 分钟至少死 2 次、经济和经验增速均不超过对位的 75%，中期节奏分不超过 40 且无已识别的 Gank。两个时段本人各最多 1 杀 2 助，对位各至少 2 杀、节奏前三且领先至少 20 分。20 分钟后需有队友至少 2 杀且击杀数 ÷（1 + 死亡数）更高。本人后期至少 3 杀且该比值达到 2，或成为全局节奏掌控者，不走这条判定。此标签只说明数据差距，不判定胜负责任。<br>
    常规背锅位需要同时满足零击杀、零助攻，平均每 10 分钟至少死 2 次，对位英雄同期每 10 分钟至少拿 2 杀。经济和经验增速均不高于十人中位数的 85%，且均不高于同位置对手的 75%。多人符合时按发育差距（50%）、阵亡和对手击杀（各 25%）排序。助攻未知仅标疑似，优先显示已知零助攻者。对手击杀数包含其他目标，不代表单杀次数。<br>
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
