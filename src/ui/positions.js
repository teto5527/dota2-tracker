function reviewResult(row){
  return row.m?.winnerKnown===false || typeof row.win!=="boolean" ? "unknown" : row.win ? "win" : "loss";
}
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
    const result=reviewResult(r);
    const label=`#${i+1} · ${date} · ${hname(r.hero)} · ${dur(Math.round(r.dur))}${r.localReplay?" · DEM":r.m?.parsed?"":" · 未解析"}`;
    const outcome={win:"胜",loss:"负",unknown:"胜负未知"}[result];
    return `<option value="${i}" data-result="${result}" aria-label="${esc(label+" · "+outcome)}" ${r===selected?"selected":""}>${esc(label)}</option>`;
  });
  const periods = ["0–10 分钟","10–20 分钟",merged || selected.dur<2100?"20 分钟至结束":"20–35 分钟","35 分钟后","全局"];
  const rateLabel = selected.m?.src==="stratz" && time!==ALL ? "净值/分" : "GPM";
  const team = entry => entry.player.rad===selected.rad ? "己方" : "敌方";
  const name = entry => esc(hname(entry.player.hero));
  const shortPeriods=["0–10 分钟","10–20 分钟",merged || selected.dur<2100?"20+ 分钟":"20–35 分钟","35+ 分钟","全局"];
  const cards = frames.map(({leader,note,pressure,ranked},i)=>{
    if(!ranked) note="基础统计";
    if(!available[i]) return "";
    const summary=leader ? team(leader)+" · "+name(leader)+" "+leader.window.score.toFixed(1) : note;
    const riskTitle=pressure?.provisional?"疑似背锅位":"背锅位";
    const risk=pressure ? riskTitle+" · "+hname(pressure.entry.player.hero) : "";
    return `<button type="button" data-t="${times[i]}" style="--side:${leader?(leader.player.rad===selected.rad?"var(--positive)":"var(--negative)"):"var(--mist)"}" aria-pressed="${times[i]===time}"
      aria-label="${periods[i]}，${summary}${risk?"，"+esc(risk):""}">
      <b class="phase-time">${shortPeriods[i]}</b>
      <span class="phase-avatar${leader?"":" no-leader"}">${leader?himg(leader.player.hero,"hs"):""}<b>${leader?name(leader):note}</b></span>
      ${pressure && !pressure.provisional?`<span class="phase-risk">${esc(risk)}</span>`:""}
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
      (pick.comparison ? "<span>个人评分 "+formatRating(entry.role.performance)+" · 其余队友均分 "+formatRating(pick.comparison.average)+"</span>" :
        pick.coreGap ? "<span>HD "+fmt(entry.player.hd)+" vs "+fmt(rival.player.hd)+"</span>" :
        provisional ? "<span>助攻或位置待确认</span>" : "");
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
    ${current.ranked?.some(e=>!e.window.initiativeKnown || e.window.partial) ? '<small class="pace-hint">本阶段部分 Gank 数据缺失，仅计入已确认的贡献。</small>' : ""}</details>`;
  }
  function scoreDetails(r){
    const names={fightOutput:"团战伤害转化",farm:"发育",damage:"伤害转化",tower:"推进",survival:"生存",participation:"参战",
      initiative:"击杀助攻与游走",pressure:"对手节奏限制",denial:"压制",supportPath:"游走与辅助行动",supportCare:r.features.response!=null?"核心保护":"治疗量",laneTrade:"对线换血",laneResult:"对线表现",
      resource:"资源转化效率",sharedFarm:"借势发育折减",fightback:"逆风反打",erosion:"优势流失",caught:"被先手后连续减员",
      lowReturn:"顺风团战转化不足",exchange:"关键支援",controlBalance:"控制权重校准",
      creation:"优势创造",conversion:"资源转化",closing:"终局交换",stacks:"囤野加分",teamwork:"协作",siege:"推进贡献",inactivity:"基地停留",conduct:"行为影响"};
    const pct=n=>(100*n).toFixed(1)+"%";
    const e=r.features.resource;
    const efficiency=e ? '<div>资源转化效率 · 实际 / 同位置参考<br>'+
      (e.ambiguousFarm?'位置存疑，参战和伤害按一号位复核<br>':'')+
      '队内经济占比 '+pct(e.share)+' / '+pct(e.ref.share)+
      ' · 参战率 '+pct(e.kp)+' / '+pct(e.ref.kp)+
      ' · 伤害转化分 '+formatRating(e.damage)+' / '+formatRating(e.ref.damage)+'</div>' : "";
    const u=r.features.utility;
    if(u){
      const labels={stuns:"控制秒数",healing:"治疗量",dewards:"反眼",stacks:"囤野次数"};
      names.supportCare=u.terms.map(t=>labels[t.key]+" "+fmt(t.value)).join(" + ")+" · ";
    }
    const parts=r.breakdown.map(x=>x.share
      ? names[x.key]+" "+formatRating(x.value)+" × "+pct(x.share)+" = "+formatRating(x.points)
      : names[x.key]+" —").join("<br>");
    const changes=Object.entries(r.adjustments).filter(([,n])=>n).map(([key,n])=>
      names[key]+" "+(n>0?"+":"")+(key==="stacks"?Number((n/10).toFixed(3)):formatRating(n)));
    const blend=r.phaseWeight?'<div>全局基础 '+formatRating(r.score)+' × '+pct(1-r.phaseWeight)+
      ' · 阶段均分 '+formatRating(r.phaseScore)+' × '+pct(r.phaseWeight)+'</div>':"";
    return '<details><summary>评分明细 · '+formatRating(r.performance)+'</summary>'+
      '<div>可用权重 '+r.coverage+'%'+(r.limited?' · 部分数据受限':'')+'</div>'+parts+
      (r.shared?'<div>同路加分 +'+formatRating(r.shared)+'</div>':'')+blend+
      efficiency+(changes.length?'<div>'+changes.join(' · ')+'</div>':'')+'</details>';
  }
  function rolePanel(p){
    const r=p.role;
    if(!r) return "";
    const title=["","核心发育与输出","中路节奏","压制敌方核心","对线与游走","保护核心"][p.player.pos];
    const facts=[title];
    if(p.window.tempoWeights){
      const label=p.window.tempoWeights.length===6 ? "节奏得分 · 发育 / 击杀助攻 / 战斗贡献 / 主动贡献 / 局势变化 / 参战奖励" : "节奏得分 · 发育 / 击杀助攻 / 伤害 / 主动贡献 / 局势变化";
      facts.push("<span>"+label+"</span> "+p.window.tempoPoints.map((n,i)=>p.window.tempoWeights[i]?n+" / "+p.window.tempoWeights[i]:"—").join(" · "));
      if(!p.window.assistsKnown) facts.push("助攻记录缺失，保留击杀和已确认的游走贡献");
      if(p.window.confirmedFights) facts.push("<span>有参与证据的团战（不计入助攻）</span> × "+p.window.confirmedFights);
      if(p.window.openings==null) facts.push("缺少先手记录");
      if(p.window.tempoWeights.length===6 && p.window.saves==null) facts.push("缺少救援记录");
    }
    const fullAssists=p.window.assistEvidence?.filter(e=>e.credit===1).length;
    if(fullAssists) facts.push("<span>按击杀计分的助攻</span> "+fullAssists+" / "+p.window.a);
    if(p.window.saves) facts.push("<span>有效救援</span> × "+p.window.saves);
    if(p.window.gankImpact?.events.length){
      const labels={roshan:"己方击杀肉山",building:"摧毁敌方建筑",gold:"持续经济收益",pick:"未确认后续收益"};
      const rows=p.window.gankImpact.events.map(e=>dur(Math.floor(e.time))+" · "+
        e.targets.map(id=>esc(hname(id))).join(" / ")+" · <span>"+labels[e.result]+"</span>"+
        (e.at!=null?" "+dur(Math.floor(e.at)):"")+
        (e.held!=null?" · <span>经济差变化</span> "+sign(e.held):"")+(e.traded?" · <span>阵亡交换未占优</span>":"")+
        (e.estimated?" · <span>推算抓人</span>":""));
      facts.push('<details class="gank-impact"><summary><span>Gank 责任减免</span> '+(r.gankRelief?"−"+r.gankRelief:"0")+
        '</summary>'+rows.join("<br>")+'<br><span>同一波只计一次，后续目标属于团队收益。</span></details>');
    }
    if(p.window.eventTempo) facts.push("关键事件节奏调整 "+(p.window.eventTempo>0?"+":"")+p.window.eventTempo);
    if(r.outputRelief) facts.push("主要输出与团战转化 · 责任分 −"+r.outputRelief);
    if(p.window.rotationCredit>0) facts.push("Gank 助攻提升战斗分 +"+p.window.rotationCredit+" / "+p.window.tempoWeights[1]);
    const trades=r.features?.trades;
    if(trades) facts.push("有利交换 · "+trades.exchanges.map(t=>dur(t.start)+" ("+t.kills+"–"+t.losses+")").join(" / ")+
      " · 生存项减计阵亡 "+trades.discount);
    const leverage=r.features?.leverage;
    if(leverage){
      if(leverage.closing!=null) facts.push("<span>持续领先至少 15,000</span> · "+
        dur(leverage.closing)+" <span>后团队击杀权重减半</span> · <span>本人击杀助攻</span> × "+leverage.reduced);
      if(leverage.recovery) facts.push("<span>逆风经济回升期间参与击杀</span> × "+leverage.recovery+" · <span>权重提高 20%</span>");
    }
    const frontline=r.features?.frontline;
    if(frontline){
      const rows=frontline.events.map(e=>dur(Math.floor(e.start))+" · "+
        (e.opened?"<span>确认开团</span> · ":"")+
        (e.taken?"<span>交战承伤</span> "+fmt(e.taken)+" ("+e.share+"%) · ":"")+
        esc(hname(e.hero))+" · <span>击杀与阵亡</span> "+e.kills+" / "+e.losses);
      facts.push("<details><summary><span>前排交战净击杀为正</span> "+frontline.wins+" / "+
        frontline.events.length+"</summary>"+rows.join("<br>")+
        "<br><small>仅统计有击杀记录的交战，承伤比例为该次交战中本人占己方承伤的比例。</small></details>");
    }
    const conversion=r.features?.midConversion;
    if(conversion){
      const labels={smoke:"开雾击杀",rotation:"对线游走",pick:"抓人",estimated:"推测抓人",opening:"确认开团"};
      const rows=conversion.events.map(e=>dur(Math.floor(e.time))+" · <span>"+labels[e.kind]+"</span> · "+
        esc(hname(e.hero))+" → "+(e.objective?dur(e.at)+" <span>"+(e.objective==="roshan"?"击杀肉山":"摧毁敌塔")+"</span>"
          : "<span>当分钟团队经济差改善</span> +"+fmt(e.swing)));
      facts.push("<details><summary><span>中单行动与团队收益</span> × "+rows.length+"</summary>"+
        rows.join("<br>")+"<br><small>团队收益仅表示时间关联，无法确定个人因果贡献。</small></details>");
    }
    const fights=r.features?.fights;
    if(fights){
      const rows=fights.samples.map(s=>dur(s.start)+" · <span>"+(s.basis==="nwt"?"战前净资产占比":"战前累计收入占比")+
        "</span> "+(100*s.economy).toFixed(1)+"% · <span>团战伤害占比</span> "+(100*s.damage).toFixed(1)+"%"+
        (s.key?" · <span>双方阵亡核心人数差至少 2 人</span> ×1.5":""));
      facts.push("<details><summary>20 分钟后 · "+fights.samples.length+" 场有效团战 · 团战伤害转化 "+
        formatRating(fights.score)+"/10</summary>"+rows.join("<br>")+"</details>");
    }
    if(r.siege?.bonus) facts.push("推进贡献 +"+formatRating(r.siege.bonus));
    if(r.activity?.ratio) facts.push("1v2+ · "+dur(p.player.activity.solo)+" / "+dur(p.player.activity.lane)+" · "+Math.round(100*r.activity.ratio)+"%");
    if(r.activity?.idle) facts.push("AFK? · "+dur(r.activity.idle)+" · −"+formatRating(r.activity.penalty));
    const visits=r.lane.visits;
    if(visits?.length){
      const rows=visits.map(v=>{
        const events=v.targets.map(x=>(x.kill?"击杀 ":"助攻 ")+esc(hname(x.hero)));
        const parts=[dur(v.start)+"–"+dur(v.end)+" "+["","下路","中路","上路"][v.lane],
          events.length?events.join(" / "):"未确认击杀参与"];
        if(v.seconds) parts.push("核心在原路 "+dur(v.seconds));
        if(v.solo) parts.push("1v2+ "+dur(v.solo));
        if(v.wave!=null) parts.push("原路兵线正补 "+v.wave);
        return parts.join(" · ");
      });
      facts.push("<details><summary>辅助跨路记录 × "+visits.length+"</summary>"+rows.join("<br>")+"</details>");
    }
    const protection=r.lane.protection;
    if(protection){
      const rows=protection.episodes.map(e=>{
        const action=[e.control?"控制攻击者":"",e.heal?"治疗 +"+fmt(e.heal):""].filter(Boolean).join(" · ");
        const outcome=e.outcome===null?"存活情况未知":e.outcome?"15 秒内阵亡":"存活 15 秒";
        return dur(Math.floor(e.start))+" · "+fmt(e.damage)+" · "+
          (action || (e.responded?"伤害反击":"未记录反击或治疗"))+" · "+outcome+
          (e.wave==null?"":" · 兵线正补 "+e.wave);
      });
      facts.push("<details><summary>核心集中受击 × "+rows.length+" · 控制或治疗≥100 × "+protection.defended+
        "</summary>前十分钟，5 秒内累计受到至少 250 点英雄伤害。记录配对辅助的应对及受击达标后 15 秒内的结果。<br>"+rows.join("<br>")+"</details>");
    }
    const access=r.lane.access;
    if(access){
      const total=values=>values.reduce((a,b)=>a+b,0);
      const rows=["己方核心 "+access.core.join(" / ")+" · 野怪正补 "+access.neutral];
      if(access.enemy) rows.push("敌方对线核心 "+access.enemy.join(" / ")+(access.enemyPartial?" · 部分记录":""));
      if(access.support) rows.push("己方配对辅助 "+access.support.join(" / "));
      for(const e of access.responses){
        const response=e.delay==null?"未记录对攻击者的反击":"首次反击 +"+e.delay.toFixed(1)+"s";
        rows.push(dur(Math.floor(e.death))+" · "+(e.nearby?"辅助在附近":"采样时辅助不在附近")+" · "+response+
          (e.control?" · 有控制":"")+(e.heal?" · 有治疗":""));
      }
      facts.push("<details><summary>前十分钟兵线正补 · "+total(access.core)+
        (access.enemy?" vs "+(access.enemyPartial?"≥":"")+total(access.enemy):"")+
        "</summary>每两分钟一组<br>"+rows.join("<br>")+"</details>");
    }
    const trade=r.lane.trading;
    if(trade){
      const pair=t=>fmt(t.dealt)+" / "+fmt(t.taken);
      facts.push("前十分钟同路英雄伤害 · 输出 / 承伤");
      facts.push("己方辅助合计 "+pair(trade.own)+" · 敌方辅助合计 "+pair(trade.enemy));
      facts.push("核心承伤 "+fmt(trade.own.coreTaken)+" · 来自敌方辅助 "+fmt(trade.enemy.onCore));
      if(p.player.pos>=4){
        facts.push("本人输出 / 承伤 "+pair(trade));
        if(trade.quiet) facts.push("核心持续受压，辅助换血较少");
        if(trade.relief) facts.push("换血扣分减免 "+formatRating(trade.relief));
        if(trade.adjustment) facts.push("对线子项调整 "+(trade.adjustment>0?"+":"")+formatRating(trade.adjustment));
      }else if(trade.windows.length) facts.push("受压时段 "+trade.windows.map(x=>x.start/60+"–"+(x.start/60+2)+" 分钟").join(" / "));
    }
    if(r.lane.presence){
      const a=r.lane.presence;
      facts.push("核心附近 "+dur(a.seconds)+" / "+dur(a.lane)+" · 对线优势系数 "+Math.round(a.credit*100)+"%");
    }
    if(r.shared>0) facts.push("同路 "+esc(hname(r.lane.core))+" 优势 · 本阶段基础分 +"+formatRating(r.shared));
    if(r.lane.denial>=70) facts.push("限制敌方一号位");
    if(r.offlane){
      const o=r.offlane;
      facts.push(`15–${o.minute} 分钟 正补 ${o.ownFarm} 对 ${o.rivalFarm}，${dur(o.start)}–${dur(o.end)} 击杀 ${o.kills} 对 ${o.rivalKills}`);
      facts.push(`被对方三号位击杀 ${o.direct} 次，期间团战伤害 ${fmt(o.damage)} 对 ${fmt(o.rivalDamage)}`);
    }
    if(r.midCase && r.components[4]===r.penalty){
      const c=r.midCase;
      facts.push("中路失控净加 "+r.penalty+" 分（反制减免 "+c.counter+"）");
      facts.push("<span>10–20 分钟有效行动</span> "+c.ownActions.toFixed(1)+" / "+c.enemyActions.toFixed(1));
      if(c.gap) facts.push("20 分钟经济落后至少一半");
      if(c.streak){
        if(c.direct) facts.push("<span>前十分钟被对位击杀</span> "+c.laneKills);
        facts.push("<span>"+(c.continued?"中路压力延续至 20 分钟后":"对线受压延续至中期")+"</span> · "+c.streak);
      }
    }
    if(r.source?.count>=2) facts.push("被"+esc(hname(r.source.hero))+"击杀 "+r.source.count+"/"+r.source.deaths+
      (r.source.relief?" · 责任减免 "+r.source.relief:""));
    const counters=r.features.counterProtection;
    if(counters){
      const rows=counters.events.map(e=>dur(Math.floor(e.t))+" · "+esc(hname(e.attacker))+" → "+esc(hname(e.core))+
        " · <span>"+(e.killed?"攻击者阵亡":"攻击中断至少 5 秒")+"</span>");
      facts.push("<details><summary><span>反手控制后核心存活 10 秒</span> × "+rows.length+
        "</summary>"+rows.join("<br>")+"</details>");
    }
    if(time===ALL && p.player.wardKills?.length){
      const rows=p.player.wardKills.map(([t,slot])=>{
        const target=selected.m.players.find(q=>q.slot===slot && q.rad!==p.player.rad);
        return target?dur(Math.floor(t))+" · "+esc(hname(target.hero)):"";
      }).filter(Boolean);
      if(rows.length) facts.push("<details><summary><span>假眼附近敌人后续阵亡</span> × "+rows.length+
        "</summary>"+rows.join("<br>")+"<br><small>阵亡前 3–15 秒曾靠近假眼，无法确认实际视野，不计分。</small></details>");
    }
    const plays=r.features.plays??[],details=[];
    const outcomes=r.features.outcomes;
    if(outcomes){
      details.push("<span>控制后 12 秒净击杀为正</span> "+outcomes.wins+" / "+outcomes.count+
        " · <span>确认开团</span> "+outcomes.openings+
        (outcomes.separate?" · <span>排除独立交战阵亡</span> "+outcomes.separate:""));
    }
    for(const fight of outcomes?.keyFights??[]){
      details.push(dur(Math.floor(fight.t))+" · <span>"+(fight.behind?"逆风团战控制":"连续击杀团战控制")+
        "</span> · "+esc(hname(fight.hero)));
    }
    for(const e of plays){
      const who=esc(hname(e.hero));
      details.push(dur(Math.floor(e.t))+" · "+(e.type!==1
        ? (e.type===2?"先手控制 ":"跟进控制 ")+who+" · "+esc(hname(e.ally))+" 跟进 · "+(e.value-e.t).toFixed(1)+"s 后击杀"
        : "低血量治疗 "+who+" +"+fmt(e.value)+" · 存活至少 10 秒"));
      if(e.statusKey) details.push("<span>有益状态</span> · "+esc(e.statusKey.replace(/_/g," "))+" · 同一救援事件");
      if(e.recovery) details.push(esc(hname(e.hero))+" · <span>治疗后 10 秒内参与击杀</span> "+esc(hname(e.recovery)));
    }
    const statuses=r.features.beneficialStatuses??[];
    if(statuses.length){
      const rows=statuses.map(e=>dur(Math.floor(e.t))+" · "+esc(hname(e.hero))+" · "+
        esc(e.key.replace(/_/g," "))+" · "+(e.family==="offense"?"战斗转化证据":e.family==="death_prevention"?"极低生命值存活":"战斗存活证据"));
      facts.push("<details><summary><span>有益状态</span> × "+rows.length+"</summary>"+
        rows.join("<br>")+"<br><small>战斗结果为间接证据，不代表精确减伤或伤害增益</small></details>");
    }
    if(details.length){
      const summary=["","低血量治疗","先手控制","跟进控制"].map((label,i)=>{
        const count=plays.filter(e=>e.type===i).length;
        return count?label+" × "+count:"";
      }).filter(Boolean).join(" · ");
      facts.push("<details><summary>"+summary+"</summary>"+details.join("<br>")+"</details>");
    }
    if(r.teamwork) facts.push((r.playCredit>r.participationCredit?"控制与救援":p.player.pos<=3 && (r.features.statusUnits>0 || plays.some(e=>e.statusKey))?"有益状态":"参战率 "+Math.round(100*r.kp)+"%")+" · 协作 +"+formatRating(r.teamwork));
    if(p.player.pos<=3 && r.comeback?.kills){
      const c=r.comeback,g=c.best;
      facts.push('<span class="comeback-note"><span>逆风击杀</span> '+c.kills+' · <span>追分窗口内击杀</span> '+c.converted+
        (c.shutdowns?' · <span>其中击杀中期领跑者</span> '+c.shutdowns:'')+
        ' · <span>战场分加成</span> +'+c.bonus+'</span>');
      if(g) facts.push('<span>追分前后经济差</span> '+g.start+' 分钟 '+sign(g.before)+' → '+g.end+' 分钟 '+sign(g.after)+' → '+(g.end+1)+' 分钟 '+sign(g.held));
    }
    if(r.carry?.underPressure){
      facts.push("20 分钟后有 "+r.carry.behind+" 个整分钟达到逆风门槛，侧重伤害与参战");
      if(r.carry.limited) facts.push("全队建筑伤害不超过对手的两成，推塔权重降至 5%");
    }
    if(r.damage!=null) facts.push("伤害转化 "+(r.damage/50).toFixed(2)+"×"+(r.damage===100?" 以上":""));
    if(time===ALL && selected.dur>2100 && r.phases.length<4) facts.push("部分阶段未计分");
    if(r.phases.length) facts.push(r.phases.map(x=>["0–10","10–20","20–35","35+"][x.i]+" 分钟 "+formatRating(x.rating)).join(" · "));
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
      ${w.rotations?`<div>对线游走 ${w.rotations} · 录像定位 ${w.located} · 分路推算 ${w.rotations-w.located}</div>`:""}
      ${w.picks?`<div>抓人 ${w.picks} · 其中推算 ${w.estimated}</div>`:""}
      ${w.fights || w.openings?`<div>团战击杀参与 ${w.fights} · 开团 ${w.openings??"—"}</div>`:""}
      ${w.unknown?`<div>交战类型未确认 ${w.unknown}</div>`:""}
      ${w.victims.length ? `<div>目标 · ${gankTargets(w)}</div>` : ""}
      ${time===ALL?combatBreakdown(selected.m,selected.m.events?.combat?.find(q=>q.slot===p.player.slot),true):""}
      ${responsibilityBars(p.role,riskScale)}${rolePanel(p)}</div>`;
  }
  const opening=time===10;
  const fighters=selected.m.players;
  const precise=opening && fighters.length===10 && fighters.every(p=>p.damage10);
  const sampled=opening && !precise && fighters.length===10 && fighters.every(p=>Array.isArray(p.laneHits));
  function damageLine(entry,opponents,lane){
    const me=entry.player;
    if(!precise && !(sampled && (lane===1 || lane===3))){
      const total=entry.window.heroDamage;
      return Number.isFinite(total)?'<div class="lane-damage"><span>英雄伤害</span><b>'+fmt(total)+'</b></div>':"";
    }
    const hits=(a,b)=>precise ? a.damage10[b.slot]??0 :
      a.laneHits.reduce((s,h)=>s+(h[0]===lane && h[2]===b.slot?h[3]:0),0);
    const enemies=fighters.filter(q=>q.rad!==me.rad);
    const taken=enemies.reduce((s,q)=>s+hits(q,me),0);
    const active=enemies.filter(q=>hits(me,q)>0 || hits(q,me)>0);
    const targets=lane?opponents:active;
    const others=active.filter(q=>!targets.some(target=>target.slot===q.slot));
    const line=q=>'<span class="hit-target">'+himg(q.hero,"hit-icon")+
      '<span>'+esc(hname(q.hero))+'</span><b>'+fmt(hits(me,q))+'</b> / '+fmt(hits(q,me))+'</span>';
    const more=others.length?'<details class="hit-others"><summary>其他交手英雄</summary>'+
      others.map(line).join("")+'</details>':"";
    return '<div class="lane-damage">'+targets.map(line).join("")+'<span class="hit-total"><span>'+
      (precise?"英雄总承伤":"同路承伤")+'</span> <b>'+fmt(taken)+'</b></span>'+more+'</div>';
  }
  function playerCell(p,opponents,lane,rating){
    if(!p) return opening?'<div class="tempo-person" aria-hidden="true"></div>':'<div class="tempo-person">无位置数据</div>';
    const hero=p.player.hero, w=p.window, r=p.role;
    const rate=key=>Number.isFinite(w[key]) ? `<b class="${w[key]===current.best?.[key]?"pace-first":""}">${fmt(w[key])}</b>` : "—";
    return `<div tabindex="-1" data-player="${p.player.slot}" class="tempo-person ${p.player.slot===selected.slot?"review-self":""} ${current.leader===p?"pacesetter":current.pressure?.entry===p?"under-pressure":""}">
      <div class="tempo-name">${himg(hero,"tempo-icon")}<div><b>${name(p)}${p.player.slot===selected.slot?" · 我":""}</b>
      ${p===current.leader?'<small class="up">节奏掌控者</small>':p===current.pressure?.entry && !current.pressure.provisional?'<small class="down">背锅位</small>':""}
      ${p.player.positionConfidence==="low"?"<small>位置待确认</small>":""}</div></div>
      <span class="total-kda"><small>${separateWindow?"累计 ":""}KDA</small>${kda(p)}</span>
      <span><small>经济</small>${p.gold==null?"—":fmt(p.gold)}</span>
      <span><small>等级</small>${p.estimated && p.level?"≈":""}${value(p.level)}</span>
      <strong><small>对位分</small>${rating==null?"—":rating.toFixed(2)}</strong>
      <div class="pace-line">${separateWindow?`<span class="window-kda">阶段 KDA <b>${kda(w)}</b></span>`:""}
        ${w.score!=null?`<span>节奏 <b>${w.score===100?"100":w.score.toFixed(1)}</b></span>`:""}
        ${r?`<span>表现 <b data-rating="${ratingTone(rating10(r.performance))}">${formatRating(r.performance)}</b></span><span>责任 <b class="${r.responsibility>=LIABILITY_MIN?"risk":""}">${r.responsibility}</b></span>`:""}
      </div>${opening?damageLine(p,opponents,lane):""}</div>`;
  }
  const comparisons=opening?openingDuels(current.pairs):current.pairs;
  const duels=comparisons.map(({ally,enemy,pos,lane,inferred,left,right,ours,theirs},i)=>{
    const gap=difference(ally?.gold,enemy?.gold);
    const heading=opening && comparisons[i-1]?.lane!==lane ?
      '<h4 class="lane-heading">'+(LANES.find(l=>l.id===lane)?.name??"游走或分路未确定")+(inferred?" <small>按位置推测</small>":"")+'</h4>':"";
    const label=opening?(ally?.player.pos??"—")+" vs "+(enemy?.player.pos??"—"):pos+" 号位";
    const key=opening?"lane-"+i:pos;
    return `${heading}<div class="tempo-duel">${playerCell(ally,theirs,lane,opening?left:ally?.rating)}
      <div class="tempo-gap"><b>${label}</b><span>${gap==null?"—":dv(gap)}</span></div>${playerCell(enemy,ours,lane,opening?right:enemy?.rating)}
      <details class="duel-more" data-fold="duel-${esc(selected.id)}-${key}"><summary aria-label="${label} 对位详情">对位详情</summary>
      ${mirrorStats(ally,enemy,snapshot==="终局" || time===ALL,selected.m?.src,time===ALL,current.best)}
      <div class="duel-breakdown">${playerDetail(ally)}${playerDetail(enemy)}</div></details></div>`;
  });
  const picker=`<section class="pane tempo-board">
    ${S.reviewOrigin?`<button type="button" class="review-back" data-return-review>← 返回${S.reviewOrigin.tab==="overview"?"概览":"比赛列表"}</button>`:""}
    <div class="review-tools"><header class="ph"><h3>复盘${metricHelp("scores","评分说明","表现和对位分满分 10 分，节奏和责任分满分 100 分。责任分越高，表示该阶段未完成位置职责的迹象越明显。展开对位详情查看加分和减免依据。")}</h3><span class="aside">已解析 ${rows.filter(r=>r.m?.parsed).length}/${rows.length} · #${esc(selected.id)}</span></header>
    <details class="review-ai" data-fold="ai-${esc(selected.id)}"><summary>AI 复盘</summary>${coachPanel(selected)}</details>
    <div class="tempo-picker">
      <button type="button" data-move="1" title="更早的比赛" ${index===rows.length-1?"disabled":""}>上一场</button>
      <select aria-label="选择比赛" id="tempo-list" data-result="${reviewResult(selected)}" data-match="${esc(selected.id)}">${options.join("")}</select>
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
    <section class="review-overview">
    <div class="review-result">${reviewHeader(selected,frames[4])}</div>
    ${notice?`<div class="phase-coverage">${notice}${missing?(S.offline?" 离线模式":state==="failed" || state==="partial"?
      '<button type="button" class="lnk" data-refresh-phase>重新补取</button>':" 正在补取…"):""}
      <button type="button" class="lnk" data-import="1">导入录像</button></div>`:""}
    ${attributionHtml(selected,frames)}
    </section>
    <section class="review-phase review-section">
    <header class="phase-heading"><b>阶段节奏</b><small>${periods[times.indexOf(time)]}</small></header>
    <div class="tempo-cards" style="--stages:${available.filter(Boolean).length}" role="group" aria-label="比赛阶段">${cards.join("")}</div>
    ${reviewGraph(selected,frames,time)}
    ${spotlight()}
    <div class="awards">${[["幕后功臣",current.helper],["战场主宰",current.dominator]].map(([title,entry])=>{
      if(!entry) return "";
      const r=entry.role;
      const why=entry===current.helper
        ? (r.playCredit>r.participationCredit || (entry.player.pos===4 && r.features.playUnits>=2) ? r.features.counterProtection?"控制与救援":"控制与救援 × "+(r.features.plays.length+(r.features.beneficialStatuses?.length??0)) : r.teamwork || (entry.window.a>=8 && r.kp>=.55) ? "参战率 "+(100*r.kp).toFixed(1)+"% · "+entry.window.a+" 助攻" : r.shared>=2 ? "同路 "+esc(hname(r.lane.core))+" 取得优势" : "参与 Gank "+entry.window.cross+" 次")
        : "战场分 "+r.battle+" · 英雄伤害 "+fmt(entry.player.hd)+" · 建筑伤害 "+(entry.player.td==null?"—":fmt(entry.player.td));
      return `<details class="role-award"><summary><b>${title}</b>　${team(entry)} · ${name(entry)}</summary>${why} · 表现 ${formatRating(r.performance)}</details>`;
    }).join("")}</div>
    <div class="phase-evidence">${tacticsReview(selected,time)}${combatReview(selected,time)}${supportReview(selected,time)}</div>
    </section>
    <section class="review-matchups review-section">
    <header class="phase-heading"><b>${opening?"三路对线":"五个位置对比"}</b><small>${!opening?"GPM / XPM · Gank · 评分依据见对位详情":precise?"录像记录的输出 / 承伤，合计含所有敌方英雄，可能与面板不同":sampled?"仅统计边路同路换血，输出 / 承伤":"导入录像可查看对每位对手的输出和承伤"}</small></header>
    <div class="tempo-caption"><b>己方</b><small>${snapshot} · 己方经济差</small><b>敌方</b></div>
    ${duels.join("") || `<div class="empty">${current.note}，请切换时间点或比赛。</div>`}
    </section>
    <div class="review-section review-sources">${qualityReview(selected)}</div>
    <details data-fold="tempo-rules"><summary>评分规则与数据说明</summary>
    对位以 5 分为基准，经济占 30%、等级 20%、击杀 25%、少死 15%、助攻 10%。扣除部分团队共同优势，差距随比赛时长平滑折算。缺项按剩余权重计算，缺经济不评分。<br>
    全局节奏分按关键事件调整 −2 至 +3。借势发育只折减对应时段超出基准的发育分，最多 0.3 分。<br>
    核心的发育、击杀助攻、伤害、主动贡献、局势变化权重为 21 / 21 / 16 / 18 / 24。四、五号位共用 14 / 24 / 14 / 19 / 24，另有 5 分参战奖励。团队至少击杀 5 次，参战率超过 50% 后按线性和平方各占一半计算，90% 得满分。辅助发育和伤害对比四名辅助，基准不低于全场最高值的 70% 和 50%。辅助的控制和队友治疗可替代部分伤害，救援计入主动贡献。辅助每 10 分钟死亡 1 次时，击杀助攻保留 70%，主动贡献保留 80%。每 10 分钟死亡 2 次及以上时，辅助按核心少死 1 次计算。缺项按个人折算。<br>
    最高分至少 35 且领先第二名至少 2 分才标出带节奏的英雄。<br>
    Gank 贡献结合目标当时的经济、近期击杀、双方交换、经济差变化和后续目标。连续抓人合并计算，重复贡献的减免逐渐减少，最多减免 12 分。<br>前 10 分钟按实际跨路击杀或助攻判断游走，缺少定位时参考分路。之后仅统计有多人配合的抓人，团战不算 Gank。录像按交战链判断开团，缺少交战记录时仅推算孤立击杀。<br>0–10 分钟含开局前击杀，10–20 分钟只统计第 10 分钟后新增数据，全局使用整场均值。STRATZ 分时使用净资产增速。<br>
    表现和对位分为十分制，节奏和责任为百分制。表现分按位置分别侧重核心发育与伤害转化、中单节奏、三号位压制、四号位对线或游走、五号位保护。同路优势为共享收益估计，只在开局分路一致时计入。没有视野、控制或救人数据时无法衡量对应贡献。<br>
    辅助同路奖励最多 0.2 分，协作、推进和囤野共用 0.3 分上限。四号位按对线、游走、控制救援择优计入职责分。五号位先手与救援各计 1 点，核心获救后 10 秒内参与击杀计 1.5 点，补控计半点，每满 1 点奖励 0.1 分。辅助全局前 4 波囤野每波加 0.025 分，之后每波加 0.01 分，最多 0.15 分。<br>
    四号位参战权重 25%，按参与击杀数除以（团队击杀数 + 1）计分，无额外参战奖励。五号位满足高参战和生存条件时可获 0.1–0.2 分，与先手救援取较高值。幕后功臣要求辅助表现至少 6.5 分。战场主宰要求核心表现至少 5.5 分且战场分唯一领先。<br>
    逆风门槛为比赛分钟数 × 200 经济，最低 3,000，最高 12,000。核心在 20 分钟后击杀时，最近整分钟须达到门槛，前一分钟须达到当时门槛的 80%。两分钟追回至少 2,000，下一分钟仍保留至少 60% 的回升，才计战场分。每杀加 1，击杀中期节奏掌控者另加 2，15 秒内连续击杀另加 1，最多加 12。逆风反打不直接豁免责任。终局阶段增速由全场均值估算。<br>
    三号位额外检查 15–30 分钟的发育与战斗贡献。双方任一人长时间断线时，比较截止至断线前。只有队伍持续领先、个人发育充足，且击杀、对边路英雄的压制和多场团战记录均显示明显差距时，才会纳入全局责任评估。<br>
    录像中敌方存活 5、4、3、2、1、0 人时，建筑伤害分别按 130%、90%、45%、20%、10%、5% 计。无法确认时按原值计。中单及辅助在敌方五人存活时造成至少 2000 建筑伤害，中单奖励 0.2–0.5 分，辅助受共享上限限制。<br>
    全局表现结合整场指标和可用阶段。责任分包含职责缺口（最多 35 分）、对位差距（25 分）、持续受压（20 分）和一项具体表现（20 分）。最后一项按位置和比赛情况选取，多个条件同时满足时只计最高项。另计中路失控、贡献减免、参与与资源及关键事件。<br>
    击杀计 1，普通助攻计 0.8，推测 Gank 助攻计 0.9。确认 Gank、先手、控制衔接或团战伤害占己方至少 30% 时，助攻计 1。多项证据只取一次。节奏分按击杀助攻合计递减。中路失控比较对线差距、10–20 分钟行动与边路施压。双方助攻齐全时计入反制，最多减免 20 分。20 分钟后单独比较新增行动与死亡。<br>
    一号位从第 20 分钟起至少五个整分钟达到逆风门槛且占有效采样至少一半时，降低发育权重。全队建筑伤害不超过对方两成时，以伤害、参战为主，建筑伤害仅占 5%。<br>非中单被领跑的敌方中单击杀至少 3 次、占死亡至少 60%、节奏分落后至少 20 分且击杀记录完整时，责任最多减免 12 分，不转嫁给其他玩家。<br>
    背锅位需符合职责失误条件，责任分至少 60 分且领先其他候选至少 8 分。全局还会比较其余队友均分、同位置对手和多个阶段的表现。辅助须有对线受压和支援不足的证据。标签不代表胜负因果。<br>
    ≈ 为经验推算等级，历史版本可能有差异。— 为缺失值，分时助攻来自完整的 OpenDota、STRATZ 助攻日志或录像。末段治疗按最后一个整分钟采样，终局治疗使用独立统计。分时经济来自数据源的经济曲线，全局取净资产。按当前筛选显示最近 50 场，未解析场次也占名额。
    </details></section>`;
}

function changeTempoMatch(index){
  const row = tempoRows(reviewRows(filtered()))[index];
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
},(event,period)=>{
  const board=event.closest(".tempo-board");
  const phase=board.querySelector(`.tempo-cards [data-t="${period}"]`) ||
    board.querySelector(`.tempo-cards [data-t="${ALL}"]`);
  if(!phase || phase.getAttribute("aria-pressed")==="true") return board;
  S.tempoPeriod=Number(phase.dataset.t);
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
