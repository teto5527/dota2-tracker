function posHtml(filteredRows){
  const rows = tempoRows(filteredRows);
  const selected = rows.find(r=>r.id===S.tempoMatch) || rows.find(r=>r.m?.parsed) || rows[0];
  if(!selected) return '<div class="empty">没有比赛</div>';
  const index = rows.indexOf(selected);
  const frames=reviewFrames(selected);
  const merged=frames[2].minute===AFTER20;
  const times=[10,20,merged?AFTER20:35,LATE,ALL];
  const requested=S.tempoPeriod ?? S.T;
  const available=times.map((t,i)=>t===ALL || frames[i].pairs.some(pair=>
    [pair.ally,pair.enemy].some(e=>e && (e.gold!=null || e.level!=null || e.window.k>0 || e.window.d>0))));
  const preferred=merged && [35,LATE].includes(requested) ? AFTER20 : !merged && requested===AFTER20 ? 35 : requested;
  const time=available[times.indexOf(preferred)] ? preferred : ALL;
  const snapshot=time===LATE || time===AFTER20 || (time===35 && selected.dur<2100) ? "终局" : time===35 ? "35 分钟" : tlb(time);
  const current = frames[times.indexOf(time)];
  const options = rows.map((r,i)=>{
    const date = new Date(r.start*1000).toLocaleString("zh-CN",{month:"numeric",day:"numeric",hour:"2-digit",minute:"2-digit"});
    return `<option value="${i}" ${r===selected?"selected":""}>#${i+1} · ${date} · ${esc(hname(r.hero))} · ${r.m?.winnerKnown===false?"胜负未知":r.win?"胜":"负"} · ${dur(Math.round(r.dur))}${r.m?.parsed?"":" · 未解析"}</option>`;
  });
  const periods = ["0–10 分钟","10–20 分钟",merged || selected.dur<2100?"20 分钟至结束":"20–35 分钟","35 分钟后","全局"];
  const rateLabel = selected.m?.src==="stratz" && time!==ALL ? "净值/分" : "GPM";
  const team = entry => entry.player.rad===selected.rad ? "己方" : "敌方";
  const name = entry => esc(hname(entry.player.hero));
  const shortPeriods=["0–10′","10–20′",merged || selected.dur<2100?"20′起":"20–35′","35′+","全局"];
  const cards = frames.map(({leader,note,pressure,ranked},i)=>{
    if(!ranked) note="基础统计";
    if(!available[i]) return "";
    const summary=leader ? team(leader)+" · "+name(leader)+" "+leader.window.score.toFixed(1) : note;
    const riskTitle=pressure?.provisional?"疑似背锅位":"背锅位";
    const risk=pressure ? riskTitle+" · "+name(pressure.entry) : "";
    return `<button type="button" data-t="${times[i]}" style="--side:${leader?(leader.player.rad===selected.rad?"var(--positive)":"var(--negative)"):"var(--mist)"}" aria-pressed="${times[i]===time}"
      aria-label="${periods[i]}，${summary}${risk?"，"+risk:""}">
      <b class="phase-time">${shortPeriods[i]}</b>
      <span class="phase-avatar${leader?"":" no-leader"}">${leader?himg(leader.player.hero,"hs"):""}<b>${leader?name(leader):note}</b></span>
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
    const {entry,rival,provisional}=pick;
    const why = `<span>${pick.reason} · 责任分 ${pick.responsibility} · 对位 ${name(rival)}</span>`+
      (provisional ? "<span>助攻或位置待确认</span>" : "");
    if(pick.history){
      const won = entry.player.rad===selected.rad ? selected.win : !selected.win;
      return `<div class="pressure-box">
        <small>${provisional?"疑似背锅位":"背锅位"} · ${entry.player.pos}号位 · ${won?"胜方":"负方"}</small>
        <b>${team(entry)} · ${name(entry)}</b>
        ${why}
        <details data-fold="history-${esc(selected.id)}-${time}"><summary>前中期对比</summary>${pick.history.map(({own,opp},i)=>`<span>${periods[i]}　${own.k}/${own.d}/${own.a ?? "?"}　节奏分 ${own.score.toFixed(1)} 对 ${opp.score.toFixed(1)}</span>`).join("")}
        <span>20 分钟后　本人 ${pick.ownLate.k} 杀 ${pick.ownLate.d} 死，队友 ${name(pick.teammate.entry)} ${pick.teammate.late.k} 杀 ${pick.teammate.late.d} 死</span></details>
      </div>`;
    }
    return `<div class="pressure-box">
      <small>${provisional?"疑似背锅位":"背锅位"} · ${entry.player.pos}号位</small>
      <b>${team(entry)} · ${name(entry)}</b>
      ${why}
    </div>`;
  }
  function spotlight(){
    if(!current.pairs.length) return "";
    if(!current.ranked){
      const {start,end}=tempoRange(selected.m,time);
      const ga=selected.m.ga;
      const change=difference(ga?.[Math.floor(end)],ga?.[start]);
      const delta=change==null?"":`己方经济差变化 ${sign(selected.rad?change:-change)} · `;
      return `<div class="pace-leaders">${leaders("gpm",rateLabel)}${leaders("xpm","XPM")}</div>
        <small class="pace-hint">${delta}部分玩家缺少发育或击杀记录，仅比较已记录的数据。</small>`;
    }
    const lead=current.leader, w=lead?.window;
    const reason = lead ? [
      w.gpm===current.best.gpm ? rateLabel+" 第一" : "",
      w.xpm===current.best.xpm ? "XPM 第一" : "",
      w.d===0 && w.k>=2 ? w.k+" 杀零阵亡" : w.k+" 杀 "+w.d+" 死",
      w.cross>0 ? "Gank "+gankLabel(w)+" 次" : ""
    ].filter(Boolean).join("　") : "";
    return `<div class="pace-focus">
      <div class="pace-main"><small>节奏掌控者 · ${shortPeriods[times.indexOf(time)]}</small>
      ${lead ? `<b>${team(lead)} · ${name(lead)} · ${w.score.toFixed(1)}</b><span>${reason}</span>` : `<b>${current.note}</b>`}</div>
      ${pressurePanel()}
    </div>
    <details class="pace-more" data-fold="ranks-${selected.id}"><summary>节奏排行与发育领先者</summary>
    <div class="pace-leaders">${leaders("gpm",rateLabel)}${leaders("xpm","XPM")}</div>
    <div class="pace-rank">${current.ranked.slice(0,3).map((p,i)=>`
      <div><small>0${i+1}　${team(p)}</small><b>${name(p)}</b><span>${p.window.score.toFixed(1)}</span>
      <i style="--rate:${p.window.score}%;--side:var(--${p.player.rad===selected.rad?"jade":"ember"})"></i></div>`).join("")}</div>
    <small class="pace-hint">Gank 成功按参与击杀估算，击杀和助攻等权。≥ 表示部分助攻无法匹配目标，仅列出已识别次数。</small>
    ${current.ranked && !current.crossKnown ? '<small class="pace-hint">本阶段 Gank 数据不完整，未计入节奏分。</small>' : ""}</details>`;
  }
  function scoreDetails(r){
    const names={fightOutput:"团战伤害转化",farm:"发育",damage:"伤害转化",tower:"推进",survival:"生存",participation:"参战",
      initiative:"击杀助攻与游走",pressure:"对手节奏限制",denial:"压制",supportPath:"对线与游走",laneResult:"对线表现",
      teamwork:"协作",siege:"推进贡献",inactivity:"基地停留",conduct:"行为影响"};
    const pct=n=>(100*n).toFixed(1)+"%";
    const u=r.features.utility;
    names.supportOutput=names.damage;
    if(u && (r.damage==null || u.score>r.damage)){
      const labels={stuns:"控制秒数",healing:"治疗量",dewards:"反眼",stacks:"拉野次数"};
      names.supportOutput=u.terms.map(t=>labels[t.key]+" "+fmt(t.value)).join(" + ")+" · ";
    }
    const parts=r.breakdown.map(x=>x.share
      ? names[x.key]+" "+formatRating(x.value)+" × "+pct(x.share)+" = "+formatRating(x.points)
      : names[x.key]+" —").join("<br>");
    const changes=Object.entries(r.adjustments).filter(([,n])=>n).map(([key,n])=>
      names[key]+" "+(n>0?"+":"")+formatRating(n));
    const blend=r.phaseWeight?'<div>全局基础 '+formatRating(r.score)+' × '+pct(1-r.phaseWeight)+
      ' · 阶段均分 '+formatRating(r.phaseScore)+' × '+pct(r.phaseWeight)+'</div>':"";
    return '<details><summary>评分明细 · '+formatRating(r.performance)+'</summary>'+
      '<div>可用权重 '+r.coverage+'%'+(r.limited?' · 部分数据受限':'')+'</div>'+parts+
      (r.shared?'<div>同路加分 +'+formatRating(r.shared)+'</div>':'')+blend+
      (changes.length?'<div>'+changes.join(' · ')+'</div>':'')+'</details>';
  }
  function rolePanel(p){
    const r=p.role;
    if(!r) return "";
    const title=["","核心发育与输出","中路节奏","压制敌方核心","对线与游走","保护核心"][p.player.pos];
    const facts=[title];
    const fights=r.features?.fights;
    if(fights) facts.push("20 分钟后 · "+fights.samples.length+" 场有效团战 · 团战伤害转化 "+formatRating(fights.score)+"/10");
    if(r.siege?.bonus) facts.push("推进贡献 +"+formatRating(r.siege.bonus));
    if(r.activity?.ratio) facts.push("1v2+ · "+dur(p.player.activity.solo)+" / "+dur(p.player.activity.lane)+" · "+Math.round(100*r.activity.ratio)+"%");
    if(r.activity?.idle) facts.push("AFK? · "+dur(r.activity.idle)+" · −"+formatRating(r.activity.penalty));
    if(r.shared>0) facts.push("同路 "+esc(hname(r.lane.core))+" 优势 · 本阶段基础分 +"+formatRating(r.shared));
    if(r.lane.denial>=70) facts.push("限制敌方一号位");
    if(r.offlane){
      const o=r.offlane;
      facts.push(`15–${o.minute}′ 正补 ${o.ownFarm} 对 ${o.rivalFarm}，${dur(o.start)}–${dur(o.end)} 击杀 ${o.kills} 对 ${o.rivalKills}`);
      facts.push(`被对方三号位击杀 ${o.direct} 次，期间团战伤害 ${fmt(o.damage)} 对 ${fmt(o.rivalDamage)}`);
    }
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
    if(r.teamwork) facts.push("参战率 "+Math.round(100*r.kp)+"% · 协作 +"+formatRating(r.teamwork));
    if(r.comeback?.kills) facts.push('<span class="comeback-note">逆风击杀 '+r.comeback.kills+" · 其中击杀中期领跑者 "+r.comeback.shutdowns+" · 战场分加成 +"+r.comeback.bonus+"</span>");
    if(r.carry?.underPressure){
      facts.push("20 分钟后有 "+r.carry.behind+" 个整分钟落后至少 3000 经济，侧重伤害与参战");
      if(r.carry.limited) facts.push("全队建筑伤害不超过对手的两成，推塔权重降至 5%");
    }
    if(r.damage!=null) facts.push("伤害转化 "+(r.damage/50).toFixed(2)+"×"+(r.damage===100?" 以上":""));
    if(time===ALL && selected.dur>2100 && r.phases.length<4) facts.push("部分阶段未计分");
    if(r.phases.length) facts.push(r.phases.map(x=>["0–10","10–20","20–35","35+"][x.i]+"′ "+formatRating(x.rating)).join(" · "));
    return `<ul>${facts.map(f=>`<li>${f}</li>`).join("")}</ul>${scoreDetails(r)}`;
  }
  const value = v=>Number.isFinite(v)?v:"—";
  const kda = p=>[p.k,p.d,p.a].map(value).join("/");
  const separateWindow=time!==10 && time!==ALL;
  const riskScale=Math.max(1,...current.pairs.flatMap(({ally,enemy})=>
    [ally,enemy].flatMap(p=>p?.role?.components?.map(Math.abs) ?? [])));
  function playerDetail(p){
    if(!p) return "<div>无位置数据</div>";
    const w=p.window;
    return `<div class="role-panel"><b>${name(p)}</b>${p.player.name?" · "+esc(p.player.name):""}
      ${gankLabel(w)!=="—" ? `<div>Gank · ${gankLabel(w)}</div>`:""}
      ${w.gankKills!=null || w.gankAssists!=null?`<div>Gank 击杀 ${value(w.gankKills)} · 助攻 ${w.partial && w.gankAssists?"≥":""}${value(w.gankAssists)}</div>`:""}
      ${w.victims.length ? `<div>目标 · ${gankTargets(w)}</div>` : ""}
      ${time===ALL?combatBreakdown(selected.m,selected.m.events?.combat?.find(q=>q.slot===p.player.slot),true):""}
      ${responsibilityBars(p.role,riskScale)}${rolePanel(p)}</div>`;
  }
  function playerCell(p){
    if(!p) return '<div class="tempo-person">无位置数据</div>';
    const hero=p.player.hero, w=p.window, r=p.role;
    const rate=key=>Number.isFinite(w[key]) ? `<b class="${w[key]===current.best?.[key]?"pace-first":""}">${fmt(w[key])}</b>` : "—";
    return `<div tabindex="-1" data-player="${p.player.slot}" class="tempo-person ${p.player.slot===selected.slot?"review-self":""} ${current.leader===p?"pacesetter":current.pressure?.entry===p?"under-pressure":""}">
      <div class="tempo-name">${himg(hero,"tempo-icon")}<div><b>${name(p)}${p.player.slot===selected.slot?" · 我":""}</b>
      ${p.player.positionConfidence==="low"?"<small>位置待确认</small>":""}</div></div>
      <span class="total-kda"><small>${separateWindow?"累计 ":""}KDA</small>${kda(p)}</span>
      <span><small>经济</small>${p.gold==null?"—":fmt(p.gold)}</span>
      <span><small>等级</small>${p.estimated && p.level?"≈":""}${value(p.level)}</span>
      <strong><small>对位分</small>${p.rating==null?"—":p.rating.toFixed(2)}</strong>
      <div class="pace-line">${separateWindow?`<span class="window-kda">阶段 KDA <b>${kda(w)}</b></span>`:""}
        ${w.score!=null?`<span>节奏 <b>${w.score===100?"100":w.score.toFixed(1)}</b></span>`:""}
        ${r?`<span>表现 <b>${formatRating(r.performance)}</b></span><span>责任 <b class="${r.responsibility>=70?"risk":""}">${r.responsibility}</b></span>`:""}
      </div></div>`;
  }
  const duels = current.pairs.map(({ally,enemy,pos})=>{
    const gap = difference(ally?.gold,enemy?.gold);
    return `<div class="tempo-duel">${playerCell(ally)}
      <div class="tempo-gap"><b>${pos} 号位</b><span>${gap==null?"—":dv(gap)}</span></div>${playerCell(enemy)}
      <details class="duel-more" data-fold="duel-${esc(selected.id)}-${pos}"><summary aria-label="${pos} 号位对位详情">对位详情</summary>
      ${mirrorStats(ally,enemy,snapshot==="终局" || time===ALL,rateLabel,time===ALL,current.best)}
      <div class="duel-breakdown">${playerDetail(ally)}${playerDetail(enemy)}</div></details></div>`;
  });
  const picker=`<section class="pane tempo-board">
    ${S.reviewOrigin?`<button type="button" class="review-back" data-return-review>← 返回${S.reviewOrigin.tab==="overview"?"概览":"比赛列表"}</button>`:""}
    <div class="review-tools"><header class="ph"><h3>复盘${metricHelp("scores","评分说明","表现和对位分满分 10 分。节奏和责任满分 100 分。责任越高表示失误风险越高，展开对位详情可查看依据。")}</h3><span class="aside">已解析 ${rows.filter(r=>r.m?.parsed).length}/${rows.length}</span></header>
    <details class="review-ai" data-fold="ai-${esc(selected.id)}"><summary>AI 复盘</summary>${coachPanel(selected)}</details>
    <div class="tempo-picker">
      <button type="button" data-move="1" title="更早的比赛" ${index===rows.length-1?"disabled":""}>上一场</button>
      <select aria-label="选择比赛" id="tempo-list" data-match="${esc(selected.id)}">${options.join("")}</select>
      <button type="button" data-move="-1" title="更新的比赛" ${index===0?"disabled":""}>下一场</button>
    </div></div>
    `;
  if(!selected.m?.parsed){
    const state=parseState(selected);
    const board=selected.scoreboard;
    const status=board?"终局记分板 · 尚无分段记录":S.offline?"离线模式":
      selected.boardState==="failed" || selected.boardState==="empty"?
        '<button class="lnk" type="button" data-refresh-phase>重新获取记分板</button>':"正在读取比赛详情…";
    return picker+`<div class="phase-coverage"><b>${esc(hname(selected.hero))} · ${selected.win?"胜":"负"} · ${dur(selected.dur)}</b>
      <p>KDA ${kda(selected)} · GPM ${value(selected.gpm)} · XPM ${value(selected.xpm)} · 正补 ${value(selected.lh)}</p>
      ${status}　${state==="wait"?"解析排队中，完成后自动刷新":!board && !selected.boardState && !S.offline?"":
        `<button class="lnk" type="button" data-parse="${selected.id}">请求解析</button>`}
      <button class="lnk" type="button" data-import="1">导入录像</button></div>
      ${board?boardDetail({...selected,m:board}):""}</section>`;
  }
  const missing=needsPhaseData(selected.m);
  const state=missing && phaseRequests.get(selected.m);
  const notice=merged?"缺少完整的 35 分钟记录，已合并展示 20 分钟至终局。":missing?"部分分钟记录缺失，已保留可用统计。":"";
  return picker+`
    <div class="review-result">${reviewHeader(selected,frames[4])}</div>
    ${notice?`<div class="phase-coverage">${notice}${missing?(S.offline?" 离线模式":state==="failed" || state==="partial"?
      '<button type="button" class="lnk" data-refresh-phase>重新补取</button>':" 正在补取…"):""}
      <button type="button" class="lnk" data-import="1">导入录像</button></div>`:""}
    ${attributionHtml(selected,frames)}
    <div class="tempo-caption phase-heading">阶段节奏<small>#${esc(selected.id)}</small></div>
    <div class="tempo-cards" style="--stages:${available.filter(Boolean).length}" role="group" aria-label="比赛阶段">${cards.join("")}</div>
    ${reviewGraph(selected,frames,time)}
    ${tacticsReview(selected,time)}
    ${combatReview(selected,time)}
    ${supportReview(selected,time)}
    ${qualityReview(selected)}
    ${spotlight()}
    <div class="awards">${[["幕后功臣",current.helper],["战场主宰",current.dominator]].map(([title,entry])=>{
      if(!entry) return "";
      const r=entry.role;
      const why=entry===current.helper
        ? (r.teamwork ? "参战率 "+(100*r.kp).toFixed(1)+"% · "+entry.window.a+" 助攻" : r.shared>=8 ? "同路 "+esc(hname(r.lane.core))+" 取得优势" : "参与 Gank "+entry.window.cross+" 次")
        : "战场分 "+r.battle+" · 英雄伤害 "+fmt(entry.player.hd)+" · 建筑伤害 "+(entry.player.td==null?"—":fmt(entry.player.td));
      return `<details class="role-award"><summary><b>${title}</b>　${team(entry)} · ${name(entry)}</summary>${why} · 表现 ${formatRating(r.performance)}</details>`;
    }).join("")}</div>
    <div class="tempo-caption"><b>己方</b><small>${snapshot} · 己方经济差</small><b>敌方</b></div>
    ${duels.length ? `<small class="pace-hint">GPM / XPM · Gank · 评分依据见对位详情</small>` : ""}
    ${duels.join("") || `<div class="empty">${current.note}，请切换时间点或比赛。</div>`}
    <details data-fold="tempo-rules"><summary>评分规则与数据说明</summary>
    同位置双方以 5 分为基准，经济占 30%、等级 20%、击杀 25%、少死 15%、助攻 10%。差距达到双方平均经济的 40%、4 级、5 次击杀、5 次死亡或 8 次助攻时，对应项计满。缺项按剩余权重计算，缺经济不评分。<br>
    节奏分独立计算。时段经济与经验增速分别占 25、20 分，按与十人最高值的比例计分。击杀占 35 分，Gank 参与额外占 20 分，分别以全场最高次数和每 10 分钟 3 杀、2 次成功 Gank中的较大值为满分基准。两项均除以（1 + 每 10 分钟死亡次数）。无法比较 Gank 时，其余项折算为百分制。<br>
    最高分至少 35 且领先第二名至少 2 分才标出带节奏的英雄。<br>
    Gank 成功按参与击杀其他路的敌方英雄估算。击杀和助攻在 Gank 项等权，同一玩家对同一次击杀只计一次。按开局分路判断，无法区分主动游走、反蹲或团战。OpenDota 和 STRATZ 按时间和目标匹配队友击杀，录像用助攻数变化匹配唯一的队友击杀，无法定位目标的助攻不加分。<br>0–10 分钟含开局前击杀，10–20 分钟只统计第 10 分钟后新增数据，全局使用整场均值。STRATZ 分时使用净资产增速。<br>
    表现和对位分为十分制，节奏和责任为百分制。表现分按位置分别侧重核心发育与伤害转化、中单节奏、三号位压制、四号位对线或游走、五号位保护。同路优势为共享收益估计，只在开局分路一致时计入。没有视野、控制或救人数据时无法衡量对应贡献。<br>
    幕后功臣需辅助表现至少 6.5 分，有同路优势或有效 Gank，并有至少 2 助或 2 次 Gank 参与。全局另有协作路径，至少 8 助、参战率至少 55%、助攻达到死亡次数的 4 倍，可获得 0.4–0.8 分奖励。战场主宰只在全局评选，需核心表现至少 5.5 分、击杀多于死亡、有伤害转化数据且推塔转化达标或至少 5 杀。战场分按英雄伤害 30%、建筑伤害 20%、节奏 25%、伤害转化 10%、表现 15% 计，至少 50 分且唯一领先。<br>
    20 分钟后按击杀前最近整分钟判断，己方落后至少 3000 经济时每杀加 1，击杀中期节奏掌控者另加 2，15 秒内接连击杀另加 1，最多加 12 分。终局阶段增速由全场均值估算。<br>
    三号位额外检查 15–30 分钟的发育与战斗贡献。双方任一人长时间断线时，比较截止至断线前。只有队伍持续领先、个人发育充足，且击杀、Gank 和多场团战记录均显示明显差距时，才会纳入全局责任评估。<br>
    录像中敌方存活 5、4、3、2、1、0 人时，建筑伤害分别按 130%、90%、45%、20%、10%、5% 计。无法确认时按原值计。中单及辅助在敌方五人存活时造成至少 2000 建筑伤害，额外获得 0.2–0.5 分。<br>
    全局表现结合整场指标和可用阶段，阶段权重按位置和时长调整。旧缓存缺少对应时间点时跳过该阶段。责任分由职责缺口 35%、对位差距 25%、劣势持续 20% 和团队风险估计 20% 构成，另计中路失控和反制减免。胜负不参与评分。<br>
    中单反制按 10–20 分钟双方有效行动的比例减免，最多 20 分。击杀计 1、双方均有记录时助攻计 0.65、可比的 Gank 额外计 0.5。对线大幅落后且前十分钟被对位击杀至少两次，对手中期领跑时也计入持续项。全局领跑且 20 分钟后再拿至少两杀时，持续项从 10 提至 20。<br>
    一号位在第 20 分钟起至少五个整分钟落后 3000 经济且占有效采样至少一半时，降低发育权重。全队建筑伤害不超过对方两成时，以伤害、参战为主，建筑伤害仅占 5%。<br>非中单被领跑的敌方中单击杀至少 3 次、占死亡至少 60%、节奏分落后至少 20 分且击杀记录完整时，责任最多减免 12 分，不转嫁给其他玩家。<br>
    背锅位需符合位置条件、责任至少 70 分且领先其他候选至少 8 分。中路对线大幅落后、敌方中单中期至少 3 杀且节奏前三时加重责任。对线未大幅落后时，若中期敌方中单至少 5 杀、至多 1 死、至少 3 次 Gank 参与、领先 40 节奏分且己方中单至少 3 死，也检查中期失控。辅助必须同时有同路核心严重受压及自身多次死亡且零参战的证据，中期不单独评辅助背锅。位置或助攻不确定时标疑似。标签不代表胜负因果。<br>
    ≈ 为经验推算等级，历史版本可能有差异。— 为缺失值，分时助攻来自完整的 OpenDota、STRATZ 助攻日志或录像。末段治疗按最后一个整分钟采样，终局治疗使用独立统计。分时经济来自数据源的经济曲线，全局取净资产。按当前筛选显示最近 50 场，未解析场次也占名额。
    </details></section>`;
}

function changeTempoMatch(index){
  const row = tempoRows(filtered())[index];
  if(!row) return;
  S.tempoMatch = row.id;
  render();
  $("tempo-list")?.focus({preventScroll:true});
}
bindReview($("out"),jump=>{
  const board=jump.closest(".tempo-board");
  if(board.querySelector(".tempo-cards [aria-pressed=true]").dataset.t===String(ALL)) return board;
  S.tempoPeriod=null;
  S.T=ALL;
  saveForm();
  render();
  return $("out").querySelector(".tempo-board");
});
$("out").addEventListener("change",event=>{
  if(event.target.id==="tempo-list") changeTempoMatch(event.target.selectedIndex);
});
$("out").addEventListener("click",event=>{
  if(event.target.closest("[data-refresh-phase]")){
    const row=S.rows.find(r=>String(r.id)===$("tempo-list")?.dataset.match);
    if(row?.m) refreshPhaseData(row,true);
    else loadScoreboard(row,true);
    render();
    return;
  }
  const button=event.target.closest(".tempo-picker [data-move]");
  if(button) changeTempoMatch($("tempo-list").selectedIndex + Number(button.dataset.move));
});
