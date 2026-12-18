function posHtml(filteredRows){
  const rows = tempoRows(filteredRows);
  const selected = rows.find(r=>r.id===S.tempoMatch) || rows.find(r=>r.m?.parsed) || rows[0];
  if(!selected) return '<div class="empty">没有比赛</div>';
  const index = rows.indexOf(selected);
  const frames = [tempoFrame(selected,10)];
  frames.push(tempoFrame(selected,20,frames));
  frames.push(tempoFrame(selected,35,frames));
  frames.push(tempoFrame(selected,LATE,frames));
  frames.push(tempoFrame(selected,ALL,frames));
  const times=[10,20,35,LATE,ALL], time=S.tempoPeriod ?? S.T;
  const snapshot=time===LATE || (time===35 && selected.dur<2100) ? "终局" : time===35 ? "35 分钟" : tlb(time);
  const current = frames[times.indexOf(time)];
  const options = rows.map((r,i)=>{
    const date = new Date(r.start*1000).toLocaleString("zh-CN",{month:"numeric",day:"numeric",hour:"2-digit",minute:"2-digit"});
    return `<option value="${i}" ${r===selected?"selected":""}>#${i+1} · ${date} · ${esc(hname(r.hero))} · ${r.win?"胜":"负"} · ${dur(r.dur)}${r.m?.parsed?"":" · 未解析"}</option>`;
  });
  const periods = ["0–10 分钟","10–20 分钟",selected.dur<2100?"20 分钟至结束":"20–35 分钟","35 分钟后","全局"];
  const label = periods[times.indexOf(time)];
  const rateLabel = selected.m?.src==="stratz" && time!==ALL ? "净值/分" : "GPM";
  const team = entry => entry.player.rad===selected.rad ? "己方" : "敌方";
  const name = entry => esc(hname(entry.player.hero));
  const cards = frames.map(({leader,note,pressure,pressureNote},i)=>{
    const w = leader?.window;
    return `<button type="button" data-t="${times[i]}" aria-pressed="${times[i]===time}">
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
    const why = `<span>${pick.reason} · 责任分 ${pick.responsibility} · 对位 ${name(rival)}</span>`+
      (entry.role.midCase ? `<span>中期反制减免 ${entry.role.midCase.counter} 分 · 持续项 ${entry.role.midCase.streak} 分</span>` : "")+
      (provisional ? "<span>助攻记录或位置判定不确定，仅作参考</span>" : "");
    if(pick.history){
      const won = entry.player.rad===selected.rad ? selected.win : !selected.win;
      return `<div class="pressure-box">
        <small>全局 · ${provisional?"疑似背锅位":"背锅位"} · ${won?"胜方":"负方"}</small>
        <b>${team(entry)} · ${name(entry)} · ${entry.player.pos} 号位</b>
        ${why}
        ${pick.history.map(({own,opp},i)=>`<span>${periods[i]}　${own.k}/${own.d}/${own.a ?? "?"}　节奏分 ${own.score.toFixed(1)} 对 ${opp.score.toFixed(1)}</span>`).join("")}
        <span>20 分钟后　本人 ${pick.ownLate.k} 杀 ${pick.ownLate.d} 死，队友 ${name(pick.teammate.entry)} ${pick.teammate.late.k} 杀 ${pick.teammate.late.d} 死</span>
      </div>`;
    }
    return `<div class="pressure-box">
      <small>${label} · ${provisional?"疑似背锅位":"背锅位"}</small>
      <b>${team(entry)} · ${name(entry)} · ${entry.player.pos} 号位</b>
      ${why}
      <span>${w.k} 杀 / ${w.d} 死 / ${w.a==null?"助攻未知":w.a+" 助"}　对位 ${name(rival)} 拿下 ${v.k} 杀</span>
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
  function rolePanel(p){
    const r=p.role;
    if(!r) return '<div class="role-panel"><small>职责数据不足</small></div>';
    const title=["","核心发育与输出","中路节奏","压制敌方核心","对线与游走","保护核心"][p.player.pos];
    const facts=[title];
    if(r.shared>0) facts.push("同路 "+esc(hname(r.lane.core))+" 优势 · 本阶段基础分 +"+r.shared);
    if(r.lane.denial>=70) facts.push("限制敌方一号位");
    if(r.midCase){
      const c=r.midCase;
      facts.push("中路失控净加 "+r.penalty+" 分（反制减免 "+c.counter+"）");
      if(c.gap) facts.push("20 分钟经济落后至少一半");
      if(c.streak){
        const lane=c.direct?"前十分钟被对位击杀 "+c.laneKills+" 次":"对手前期领跑";
        facts.push(lane+"，对手中期"+(c.continued?"及全局":"")+"领跑 · 持续项 "+c.streak);
      }
    }
    if(r.source?.count>=2) facts.push("被"+esc(hname(r.source.hero))+"击杀 "+r.source.count+"/"+r.source.deaths+
      (r.source.relief?" · 责任减免 "+r.source.relief:""));
    if(r.teamwork) facts.push("参战率 "+Math.round(100*r.kp)+"% · 协作 +"+r.teamwork);
    if(r.comeback?.kills) facts.push("逆风击杀 "+r.comeback.kills+" · 其中击杀中期领跑者 "+r.comeback.shutdowns+" · 战场分加成 +"+r.comeback.bonus);
    if(r.carry?.underPressure){
      facts.push("20 分钟后有 "+r.carry.behind+" 个整分钟落后至少 3000 经济，侧重伤害与参战");
      if(r.carry.limited) facts.push("全队建筑伤害不超过对手的两成，推塔权重降至 5%");
    }
    if(r.damage!=null) facts.push("伤害转化 "+(r.damage/50).toFixed(2)+"×"+(r.damage===100?" 以上":""));
    if(time===ALL && selected.dur>2100 && r.phases.length<4) facts.push("部分阶段未计分");
    if(r.phases.length) facts.push(r.phases.map(x=>["0–10","10–20","20–35","35+"][x.i]+"′ "+Math.round(x.rating)).join(" · "));
    return `<div class="role-panel"><div>表现 <b>${r.performance}</b>　责任 <b class="${r.responsibility>=70?"risk":""}">${r.responsibility}</b></div>
      <small>${facts.join("　")}</small></div>`;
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
      <b>节奏分 ${w.score?.toFixed(1) ?? "—"}</b></div>${rolePanel(p)}</div>`;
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
    ${[["幕后功臣",current.helper],["战场主宰",current.dominator]].map(([title,entry])=>{
      if(!entry) return "";
      const r=entry.role;
      const why=entry===current.helper
        ? (r.teamwork ? "参战率 "+(100*r.kp).toFixed(1)+"% · "+entry.window.a+" 助攻" : r.shared>=8 ? "同路 "+esc(hname(r.lane.core))+" 取得优势" : "参与 Gank "+entry.window.cross+" 次")
        : "战场分 "+r.battle+" · 英雄伤害 "+fmt(entry.player.hd)+" · 建筑伤害 "+(entry.player.td==null?"—":fmt(entry.player.td));
      return `<div class="role-award"><b>${title}</b>${himg(entry.player.hero,"tempo-icon")}<strong>${team(entry)} · ${name(entry)}</strong><span>${why} · 表现 ${r.performance}</span></div>`;
    }).join("")}
    <div class="tempo-caption"><b>己方</b><small>${snapshot} · 己方经济差</small><b>敌方</b></div>
    ${duels.length ? `<small class="pace-hint">上排为${snapshot}累计数据，下排为${label}表现。金色 GPM、XPM 为十人最高。</small>` : ""}
    ${duels.join("") || `<div class="empty">${current.note}，请切换时间点或比赛。</div>`}
    <details><summary>评分、节奏与缺失数据说明</summary>
    同位置双方以 5 分为基准，经济占 30%、等级 20%、击杀 25%、少死 15%、助攻 10%。差距达到双方平均经济的 40%、4 级、5 次击杀、5 次死亡或 8 次助攻时，对应项计满。缺项按剩余权重计算，缺经济不评分。<br>
    节奏分独立计算。时段经济与经验增速分别占 25、20 分，按与十人最高值的比例计分。击杀占 35 分，Gank 参与额外占 20 分，分别以全场最高次数和每 10 分钟 3 杀、2 次成功 Gank中的较大值为满分基准。两项均除以（1 + 每 10 分钟死亡次数）。无法比较 Gank 时，其余项折算为百分制。<br>
    最高分至少 35 且领先第二名至少 2 分才标出带节奏的英雄。<br>
    Gank 成功按参与击杀其他路的敌方英雄估算。击杀和助攻在 Gank 项等权，同一玩家对同一次击杀只计一次。按开局分路判断，无法区分主动游走、反蹲或团战。新导入录像用助攻数变化匹配唯一的队友击杀，无法定位目标的助攻不加分。<br>0–10 分钟含开局前击杀，10–20 分钟只统计第 10 分钟后新增数据，全局使用整场均值。STRATZ 分时使用净资产增速。<br>
    表现、节奏和责任均为百分制，对位分为十分制。表现分按位置分别侧重核心发育与伤害转化、中单节奏、三号位压制、四号位对线或游走、五号位保护。同路优势为共享收益估计，只在开局分路一致时计入。没有视野、控制或救人数据时无法衡量对应贡献。<br>
    幕后功臣需辅助表现至少 65 分，有同路优势或有效 Gank，并有至少 2 助或 2 次 Gank 参与。全局另有协作路径，至少 8 助、参战率至少 55%、助攻达到死亡次数的 4 倍，可获得 4–8 分奖励。战场主宰只在全局评选，需核心表现至少 55 分、击杀多于死亡、有伤害转化数据且推塔转化达标或至少 5 杀。战场分按英雄伤害 30%、建筑伤害 20%、节奏 25%、伤害转化 10%、表现 15% 计，至少 50 分且唯一领先。<br>
    20 分钟后按击杀前最近整分钟判断，己方落后至少 3000 经济时每杀加 1，击杀中期节奏掌控者另加 2，15 秒内接连击杀另加 1，最多加 12 分。终局阶段增速由全场均值估算。<br>
    全局表现结合整场指标和可用阶段，阶段权重按位置和时长调整。旧缓存缺少对应时间点时跳过该阶段。责任分由职责缺口 35%、对位差距 25%、劣势持续 20% 和团队风险估计 20% 构成，另计中路失控和反制减免。胜负不参与评分。<br>
    中单反制按 10–20 分钟双方有效行动的比例减免，最多 20 分。击杀计 1、双方均有记录时助攻计 0.65、可比的 Gank 额外计 0.5。对线大幅落后且前十分钟被对位击杀至少两次，对手中期领跑时也计入持续项。全局领跑且 20 分钟后再拿至少两杀时，持续项从 10 提至 20。<br>
    一号位在第 20 分钟起至少五个整分钟落后 3000 经济且占有效采样至少一半时，降低发育权重。全队建筑伤害不超过对方两成时，以伤害、参战为主，建筑伤害仅占 5%。<br>非中单被领跑的敌方中单击杀至少 3 次、占死亡至少 60%、节奏分落后至少 20 分且击杀记录完整时，责任最多减免 12 分，不转嫁给其他玩家。<br>
    背锅位需符合位置条件、责任至少 70 分且领先其他候选至少 8 分。中路对线大幅落后、敌方中单中期至少 3 杀且节奏前三时加重责任。对线未大幅落后时，若中期敌方中单至少 5 杀、至多 1 死、至少 3 次 Gank 参与、领先 40 节奏分且己方中单至少 3 死，也检查中期失控。辅助必须同时有同路核心严重受压及自身多次死亡且零参战的证据，中期不单独评辅助背锅。位置或助攻不确定时标疑似。标签不代表胜负因果。<br>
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
