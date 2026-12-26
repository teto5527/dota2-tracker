function attributionHtml(row,frames,brief=false){
  const a=matchAttribution(row,frames);
  if(!a) return brief?null:"";
  const full=frames[4], risk=a.pressure;
  const name=e=>hname(e.player.hero);
  const side=e=>e.player.rad===row.rad?"己方":"敌方";
  const kda=w=>[w.k,w.d,w.a].map(v=>v??"—").join("/");
  function card(key,label,title,facts,entry){
    if(brief) return title;
    const score=entry?.role?.performance;
    const metric=["me","risk","impact"].includes(key) && Number.isFinite(score)
      ? `<span class="finding-score n" data-rating="${ratingTone(rating10(score))}">${formatRating(score)}</span>` : "";
    return `<details class="finding finding-${key}" data-fold="analysis-${esc(row.id)}-${key}"><summary><small>${label}</small><b>${esc(title)}</b>${metric}</summary>
      <p>${facts.map(esc).join("。")}。</p>
      ${entry?`<button type="button" class="lnk" data-jump="${entry.player.slot}">查看${esc(name(entry))}的全局对位 ›</button>`:""}</details>`;
  }
  const get=r=>full.ranked.find(e=>e.player.slot===r.slot);
  const who=r=>name(get(r))+(r.slot===row.slot?"（我）":"");
  const when=t=>dur(Math.round(t));
  const team=o=>o.rad===row.rad?"己方":"敌方";
  const earlyNames={drivers:"优势创造",partners:"协同参战",growth:"借势发育"};
  const timeRange=o=>o.start+"–"+o.end+" 分钟";
  function openingFact(r,key){
    const o=a.opening;
    const gap=r.gap==null?"":" · 同位置经济差 "+sign(r.gap);
    if(key==="growth"){
      const discount=get(r).role?.adjustments?.sharedFarm;
      return "前期参战 "+(r.k+r.a)+"/"+o.kills+gap+" → "+o.later+" 分钟 "+sign(r.next)+
        (r.dk!=null&&r.da!=null&&o.laterKills>0?" · 后续参战 "+(r.dk+r.da)+"/"+o.laterKills:"")+
        (discount?" · 借势发育折减 "+formatRating(discount):"");
    }
    return r.k+" K / "+(r.a??"—")+" A"+gap;
  }
  function openingCards(o){
    if(!o) return "";
    const lead=o.minute+" 分钟 · "+team(o)+" · 领先 "+fmt(o.lead);
    return Object.keys(earlyNames).map(key=>{
      const rows=o[key];
      if(!rows.length) return "";
      return card(key,earlyNames[key],team(o)+" · "+who(rows[0])+" · "+o.minute+" 分钟",
        [lead,...rows.map(r=>who(r)+" · "+openingFact(r,key))],get(rows[0]));
    }).join("");
  }
  function action(r){
    return [r.kills&&"击杀 "+r.kills,r.assists&&"助攻 "+r.assists,r.setup&&"先手控制次数 "+r.setup,
      r.follow&&"跟进控制次数 "+r.follow].filter(Boolean).join(" · ");
  }
  function recoveryCard(o){
    const top=o.actors.filter(r=>r.linked===o.actors[0].linked);
    return card("recovery-"+Number(o.rad),"逆风反打",team(o)+" · "+(top.length===1?who(top[0]):"协同反打")+
      " · 追回 "+fmt(o.after-o.before),[timeRange(o)+" · 经济差 "+sign(o.before)+" → "+sign(o.after),
      when(o.first)+"–"+when(o.last),...o.actors.map(r=>who(r)+" · "+action(r))],top.length===1?get(top[0]):null);
  }
  function lossCard(o){
    return card("loss-"+o.start,"优势流失",o.actors.map(who).join(" / ")+" · "+timeRange(o),
      [team(o)+" · 经济差 "+sign(o.before)+" → "+sign(o.after),...o.actors.map(r=>
        who(r)+" · 同位置经济差 "+sign(r.gap)+" → "+sign(r.next)+" · 领先缩水时阵亡 "+
        r.deaths.map(when).join(" / "))],o.actors.length===1?get(o.actors[0]):null);
  }
  function criticalCard(o){
    if(!o) return "";
    const event=d=>when(d.time)+" "+who(d);
    const facts=[team(o)+" · 阵亡顺序 "+o.fallen.map(event).join(" → "),
      "45 秒内双方阵亡 "+o.fallen.length+" / "+o.trades];
    if(o.control) facts.unshift(event(o.control)+" · 先手控制 "+who(o.fallen[0]));
    if(o.buybacks.length) facts.push("买活 "+o.buybacks.map(event).join(" / "));
    if(o.fort!=null) facts.push(when(o.exposed)+" 两座四塔均已失守，"+when(o.fort)+" 遗迹被摧毁");
    else facts.push(timeRange(o)+" · "+team(o)+" · 经济差 "+sign(o.before)+" → "+sign(o.after));
    return card("critical","关键阵亡",when(o.fallen[0].time)+" · "+team(o)+" · "+
      (o.fort!=null?"连续阵亡后遗迹失守":"连续阵亡后经济被反超"),facts);
  }
  function victorySummary(v,facts,r,focus){
    const labels=[];
    if(v.early){
      labels.push(earlyNames[v.early]);
      facts.push(a.opening.minute+" 分钟 · "+earlyNames[v.early]+" · "+openingFact(v.openingRecord,v.early));
    }
    if(v.response){
      labels.push("逆风反打");
      facts.push(when(a.recoveries.find(x=>x.rad===row.rad).first)+" · 逆风反打 · "+action(v.response));
    }
    if(v.linked){
      labels.push("关键团战");
      facts.push(when(a.critical.fallen[0].time)+" · 关键团战 · 参与击杀 "+v.linked);
    }
    if(r.siege?.five>=2000) labels.push("敌方五人存活时推进");
    if(v.buildingShare>=35&&focus!=="push") facts.push("全场建筑伤害占比 "+v.buildingShare+"%");
    return labels.join(" · ");
  }
  function contribution(person,personal){
    const key=personal?"me":"impact", label=personal?"个人作用":a.known?"胜方关键贡献":"关键贡献";
    if(!person) return card(key,label,personal?"个人数据不足":a.tied?"多名选手表现并列":"暂无突出人选",
      [personal?"缺少可核实的个人职责评分":"按全局职责表现选取，至少 6.5 分且需单独领先"]);
    const {e,focus,kp,damage,buildings,mid,core,gap}=person;
    const r=e.role,w=e.window;
    const facts=[`${name(e)}全局表现 ${formatRating(r.performance)} 分，KDA ${kda(w)}`];
    let title="职责表现 "+formatRating(r.performance)+" 分";
    if(focus==="performance"){
      if(e.player.pos<=3 && damage!=null){
        title="贡献全队 "+damage+"% 的英雄伤害输出";
        facts.push(`英雄伤害 ${fmt(e.player.hd)}，建筑伤害 ${e.player.td==null?"未记录":fmt(e.player.td)}`);
      }else if(kp!=null){
        title="参战率 "+kp+"%";
        facts.push(`参与全队 ${w.k+w.a} 次击杀`);
      }
    }
    switch(focus){
      case "pressure": title=(risk.provisional?"待核实 · ":"")+risk.reason; facts.push("责任分 "+r.responsibility); break;
      case "lane": title="对线保障"; facts.push(`10 分钟时，同路的${name(core)}领先对线核心 ${fmt(gap)} 经济`); break;
      case "denial": title="对线压制"; facts.push(`10 分钟时，领先同路的敌方一号位${name(person.laneRival)} ${fmt(person.laneGap)} 经济`); break;
      case "outnumbered": title="边路长期以少打多"; facts.push("1v2+ · "+dur(e.player.activity.solo)+" / "+dur(e.player.activity.lane)+" · GPM "+fmt(w.gpm)); break;
      case "farm": title=person.farmGap>0?"发育领先":"发育受限"; facts.push(`全局 GPM ${fmt(w.gpm)}，同位置的${name(person.other)}为 ${fmt(person.other.window.gpm)}`); break;
      case "mid": title="中期节奏"; facts.push(`10–20 分钟取得 ${mid.k} 次击杀，仅阵亡 ${mid.d} 次`); break;
      case "recovery": title="逆风反击"; facts.push(`逆风时击杀中期节奏领先者 ${r.comeback.shutdowns} 次`); break;
      case "roam": title="游走支援"; facts.push(`参与 Gank ${w.partial?"至少 ":""}${w.cross} 次，包含可确认的助攻`); break;
      case "support": title="团队支援"; facts.push(`全场 ${w.a} 次助攻，参战率 ${kp}%`); break;
      case "push":
        title=r.siege?.five>=2000?"敌方五人存活时推进":"建筑推进";
        facts.push("建筑伤害 "+fmt(e.player.td)+(buildings==null?"":"，占全队 "+buildings+"%"));
        break;
      case "damage": title="主要输出"; facts.push(`英雄伤害 ${fmt(e.player.hd)}，占全队 ${damage}%`); break;
      case "fight": title="团战参与"; facts.push(`参战率 ${kp}%`); break;
      case "tempo": title="节奏主导"; facts.push(`全局节奏分 ${w.score.toFixed(1)}，排名第一`); break;
    }
    if(r.siege) facts.push("敌方五人存活时 "+fmt(r.siege.five)+"，敌方至少两人阵亡时 "+fmt(r.siege.depleted)+"，加权建筑伤害 "+fmt(Math.round(r.siege.credit)));
    const fallen=a.closing?.burst.find(x=>x.victim===e.player.slot);
    if(personal && fallen) facts.push(`${dur(fallen.time)} 阵亡，${a.closing.fort-fallen.time} 秒后己方遗迹被摧毁`);
    if(personal && a.absences.some(x=>x.entry===e)) facts.push("本场有长时间断线记录，个人评分仅供参考");
    if(personal && focus!=="pressure" && r.performance>=65 && a.known && !a.won)
      facts.push("尽管比赛失利，你的职责表现达到了关键贡献候选标准");
    if(personal && a.known && e===a.impact?.e) facts.push("你的职责表现位列胜方第一");
    const v=personal && a.won && a.victory.find(x=>x.slot===e.player.slot);
    const summary=v && victorySummary(v,facts,r,focus);
    if(summary) return card(key,"个人胜利贡献",summary,facts,e);
    return card(key,label,(personal?"":name(e)+" · ")+title,facts,e);
  }
  let title="暂无明确转折", facts=["缺少连续的经济变化或明确的对位证据"], target;
  if(!a.known){
    title="胜负未知"; facts=["保留个人表现，不推断胜负原因"];
  }else if(a.closing){
    const c=a.closing, losing=a.won?"敌方":"己方";
    if(c.openBase){
      title=a.won?"破掉三路兵营，经济落后仍拿下遗迹":
        c.reversed?"三路兵营尽失，经济反超后仍失守":"三路兵营尽失，经济领先仍失守";
      facts=[`${dur(c.mega)} ${losing}六座兵营全部被摧毁，${dur(c.exposed)} 两座四塔均已失守`,
        `${c.end} 分钟时${losing}累计经济仍领先 ${fmt(-c.last)}，${dur(c.fort)} 遗迹被摧毁`];
    }else{
      title=a.won?"抓住对手连续阵亡，推进终结比赛":"连续阵亡后，两座四塔与遗迹失守";
      const fallen=[...new Set(c.burst.map(x=>x.victim))].map(slot=>name(full.ranked.find(e=>e.player.slot===slot)));
      facts=[`${c.minute} 分钟时${losing}累计经济领先 ${fmt(-c.deficit)}`,
        `${dur(c.burst[0].time)}–${dur(c.burst.at(-1).time)}，${fallen.join("、")}先后阵亡`,
        `${dur(c.exposed)} 两座四塔均已失守，${dur(c.fort)} 遗迹被摧毁`];
    }
  }else if(a.midLoss){
    target=a.midLoss.rival;
    const w=frames[1].leader.window;
    title=a.won?"中路优势带动中期节奏":"中路受压，对方中单接管节奏";
    facts=[...(a.midGap>0?[`10 分钟时，${name(target)}领先${name(risk.entry)} ${fmt(a.midGap)} 经济`]:[]),
      `${name(target)}在 10–20 分钟取得 ${w.k} 次击杀，节奏分 ${w.score.toFixed(1)}，位列全场第一`];
  }else if(a.swing){
    const {start,end,a:before,b,delta}=a.swing;
    const team=a.won?"己方":"敌方";
    title=`${start}–${end} 分钟 ${team}${before<0?"实现经济反超":before===0?"建立经济优势":"扩大经济优势"}`;
    facts=[`${team}经济差从 ${sign(before)} 变为 ${sign(b)}，5 分钟净增 ${fmt(delta)}`];
  }else if(a.impact){
    target=a.impact.e;
    title=side(target)+name(target)+"的职责表现突出";
    facts=[`胜方表现最高，${formatRating(target.role.performance)} 分。没有足够证据定位决定性时段`];
  }
  if(brief){
    const pressure=a.pressure && !a.pressure.provisional ? a.pressure.entry.player : null;
    return {
      personal:a.me && (a.me.focus!=="pressure" || pressure) ? contribution(a.me,true) : "",
      result:a.known && (a.closing || a.midLoss || a.swing || a.impact) ? title : "",
      evidence:a.closing || a.midLoss ? "" : a.swing ? "+"+fmt(a.swing.delta) :
        a.impact ? formatRating(a.impact.e.role.performance)+"/10" : "",
      pressure,leader:full.leader?.player
    };
  }
  const absence=a.absences.find(x=>a.known && x.entry.player.rad!==row.m.rw) || a.absences[0];
  const disruption=absence && card("absence","阵容影响",
    `${side(absence.entry)}${name(absence.entry)} · 断线 ${dur(absence.end-absence.start)}`,
    [`${dur(absence.start)} 断线，${absence.returned?dur(absence.end)+" 重连":"至比赛结束未见重连记录"}${absence.abandon?"，数据源标记弃赛":""}`,
      "断线期间的发育与参战数据受影响，无法据此判断个人操作或离线原因"],absence.entry);
  function offlaneFacts(o,rival){
    return [`15–${o.minute} 分钟补刀增加 ${o.ownFarm} 对 ${o.rivalFarm}，同期队伍最低经济差 ${sign(o.lead)}`,
      `${dur(o.start)}–${dur(o.end)} 击杀 ${o.kills} 对 ${o.rivalKills}，${rival}取得 ${o.otherLaneKills} 次对其他分路英雄的击杀，直接击杀同位置对手 ${o.direct} 次`,
      `完整团战记录中，${o.losses} 次本人阵亡、${rival}存活且伤害更高，团战伤害合计 ${fmt(o.damage)} 对 ${fmt(o.rivalDamage)}`];
  }
  const blame=risk?card("risk",risk.provisional?"主要责任 · 待核实":"主要责任",
    side(risk.entry)+name(risk.entry)+" · "+risk.reason,
    [`责任分 ${risk.responsibility}，同位置对手为${name(risk.rival)}`,
      ...(risk.entry.player.rad===row.m.rw && a.known?["该选手所在队伍最终获胜，责任分反映个人表现，不代表失利归因"]:[]),
      ...(risk.entry.role.deficit ? ["0–10 分钟 "+name(risk.rival)+" → "+name(risk.entry)+" × "+risk.entry.role.deficit.kills+" · HD "+fmt(risk.entry.player.hd)+" vs "+fmt(risk.rival.player.hd)+" · KP "+Math.round(risk.entry.role.kp*100)+"%"] : []),
      ...(risk.entry.role.offlane ? offlaneFacts(risk.entry.role.offlane,name(risk.rival)) : []),
      ...(risk.comparison ? ["个人评分 "+formatRating(risk.entry.role.performance)+" · 其余队友均分 "+
        formatRating(risk.comparison.average)+" · 同位置对手 "+formatRating(risk.rival.role.performance),
        "全队阵亡占比 "+Math.round(risk.comparison.deaths*100)+"% · KP "+Math.round(risk.entry.role.kp*100)+"%"] : []),
      ...(risk.comparison?.lone ? ["阵亡前 12 秒至后 20 秒无其他英雄阵亡 · "+
        risk.comparison.lone.map(when).join(" / ")] : []),
      ...((risk.comparison || risk.coreGap) ? [...(risk.comparison || risk.coreGap).gaps.map(g=>timeRange(g)+" · "+
        name(risk.entry)+" "+formatRating(g.rating)+" vs "+name(risk.rival)+" "+formatRating(g.other)),
        "HD "+fmt(risk.entry.player.hd)+" vs "+fmt(risk.rival.player.hd)] : []),
      ...(risk.history?risk.history.map(({own,opp},i)=>`${i?"10–20":"0–10"} 分钟 节奏分 ${own.score.toFixed(1)} 对 ${opp.score.toFixed(1)}`):
        [`全局 KDA ${kda(risk.entry.window)}，对手 ${kda(risk.rival.window)}`]),
      ...(risk.provisional && !risk.coreGap && !risk.comparison?["助攻记录或位置识别存在不确定性"]:[])],risk.entry)
    :card("risk","主要责任",full.pressureNote==="责任接近"?"多人责任接近":"无明确责任人",
      a.closing && full.pressureNote!=="责任接近"?["终局事件可以解释比赛如何结束，但没有单名选手达到主要责任判定标准"]:["需满足职责失误条件、责任分至少 60，且领先下一候选人至少 8 分"]);
  const conductCards=full.ranked.filter(e=>e.role?.conduct).map(e=>{
    const {signals,penalty}=e.role.conduct;
    const facts=signals.map(({kind,times,hero,gold,wards})=>{
      const n=times.length;
      const label={
        lane:"与"+(hero?hname(hero):"")+"同线近距离收兵，"+n+" 个采样段获得 "+gold+" 兵线经济",
        jungle:"进入"+(hero?hname(hero):"")+"正在打的野点后获得 "+gold+" 野怪经济，共 "+n+" 次",
        block:wards+" 个己方眼位靠近空野点，"+n+" 次整分钟未见刷新",
        fight:n+" 次关键团战期间远离战场且有打钱记录，未记录击杀、助攻、英雄或建筑伤害"
      }[kind];
      return label+" · "+times.map(dur).join(" / ");
    });
    for(const window of signals.find(s=>s.kind==="fight")?.windows??[]){
      facts.push(dur(window.t)+" · 战前领先对位 "+fmt(window.lead)+" · "+window.start+"–"+window.end+
        " 分钟 英雄伤害 "+fmt(window.damage)+" · 建筑伤害 "+fmt(window.tower));
    }
    facts.push(penalty?"全局表现 -"+formatRating(penalty)+"，责任 +"+penalty+"（同类不叠加）":"仅列线索，未扣分");
    facts.push("录像不能确认主观意图，需结合分工、兵线与技能状态判断");
    return card("conduct-"+e.player.slot,"参与与资源",side(e)+name(e),facts,e);
  }).join("");
  const activityCards=full.ranked.filter(e=>e.role?.activity?.idle).map(e=>{
    const x=e.player.activity;
    return card("idle-"+e.player.slot,"参与异常",side(e)+name(e)+" · "+dur(x.idle),
      [dur(x.start)+"–"+dur(x.start+x.idle),"存活时在己方基地近乎静止，补刀、伤害、击杀和助攻均未增长",
       ...(e.role.activity.collapse?["净资产曾超过五千，结束前连续至少三十秒低于一百"]:[]),
       "表现分调整 −"+formatRating(e.role.activity.penalty),"可能存在掉线，无法据此判断主观意图"],e);
  }).join("");
  const extra=[!risk || risk.provisional ? blame : "",criticalCard(a.critical),openingCards(a.opening),
    ...a.recoveries.map(recoveryCard),...a.leadLosses.map(lossCard),disruption,activityCards,conductCards].filter(Boolean).join("");
  const decisive=a.known && (a.closing || a.midLoss || a.swing);
  return `<section class="match-analysis"><header><b>全局复盘</b><small>展开查看依据</small></header>
    ${card("result",decisive?(a.won?"获胜关键":"失利关键"):"全局概况",title,facts,target)}
    <div class="finding-priority">
      ${a.me?contribution(a.me,true):""}
      ${risk && !risk.provisional?blame:""}
      ${a.impact && a.impact.e!==a.me?.e?contribution(a.impact,false):""}
    </div>
    ${extra?`<details class="finding-more" data-fold="evidence-${esc(row.id)}"><summary>更多复盘依据</summary>
      <div class="finding-grid">${extra}</div></details>`:""}</section>`;
}
