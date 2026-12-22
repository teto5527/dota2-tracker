function attributionHtml(row,frames){
  const a=matchAttribution(row,frames);
  if(!a) return "";
  const full=frames[4], risk=a.pressure;
  const name=e=>hname(e.player.hero);
  const side=e=>e.player.rad===row.rad?"己方":"敌方";
  const kda=w=>[w.k,w.d,w.a].map(v=>v??"—").join("/");
  function card(key,label,title,facts,entry){
    return `<details class="finding finding-${key}" data-fold="analysis-${esc(row.id)}-${key}"><summary><small>${label}</small><b>${esc(title)}</b></summary>
      <p>${facts.map(esc).join("。")}。</p>
      ${entry?`<button type="button" class="lnk" data-jump="${entry.player.slot}">查看${esc(name(entry))}的全局对位 ›</button>`:""}</details>`;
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
      case "closing": {
        const c=a.closing;
        title=c.buyback?"买活后终结比赛":c.towerHero?"拆除双四塔":"摧毁遗迹";
        if(c.buyback) facts.push(`${dur(c.buyback.time)} 买活，${dur(c.fort)} 摧毁遗迹`);
        else if(c.towerHero) facts.push(`${dur(c.towers[0].time)} 和 ${dur(c.exposed)} 先后摧毁两座四塔，${dur(c.fort)} 遗迹被摧毁`);
        else facts.push(`${dur(c.fort)} 摧毁遗迹`);
        break;
      }
      case "pressure": title=(risk.provisional?"待核实 · ":"")+risk.reason; facts.push("责任分 "+r.responsibility); break;
      case "lane": title="对线保障"; facts.push(`10 分钟时，同路的${name(core)}领先对线核心 ${fmt(gap)} 经济`); break;
      case "denial": title="对线压制"; facts.push(`10 分钟时，领先同路的敌方一号位${name(person.laneRival)} ${fmt(person.laneGap)} 经济`); break;
      case "outnumbered": title="边路长期以少打多"; facts.push("1v2+ · "+dur(e.player.activity.solo)+" / "+dur(e.player.activity.lane)+" · GPM "+fmt(w.gpm)); break;
      case "lostLead": title="中期经济领先被反超"; facts.push("20′ Δ "+sign(person.lead20)+" · GPM "+fmt(w.gpm)+" vs "+fmt(person.other.window.gpm)+" ("+name(person.other)+")"); break;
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
    if(focus==="closing" && !personal) return card(key,"终局关键贡献",name(e)+" · "+title,facts,e);
    const fallen=a.closing?.burst.find(x=>x.victim===e.player.slot);
    if(personal && fallen) facts.push(`${dur(fallen.time)} 阵亡，${a.closing.fort-fallen.time} 秒后己方遗迹被摧毁`);
    if(personal && a.absences.some(x=>x.entry===e)) facts.push("本场有长时间断线记录，个人评分仅供参考");
    if(personal && focus!=="pressure" && r.performance>=65 && a.known && !a.won)
      facts.push("尽管比赛失利，你的职责表现达到了关键贡献候选标准");
    if(personal && a.known && focus!=="closing" && e===a.impact?.e) facts.push("你的职责表现位列胜方第一");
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
    title=`${start}–${end}′ ${team}${before<0?"实现经济反超":before===0?"建立经济优势":"扩大经济优势"}`;
    facts=[`${team}经济差从 ${sign(before)} 变为 ${sign(b)}，5 分钟净增 ${fmt(delta)}`];
  }else if(a.impact){
    target=a.impact.e;
    title=side(target)+name(target)+"的职责表现突出";
    facts=[`胜方表现最高，${formatRating(target.role.performance)} 分。没有足够证据定位决定性时段`];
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
      ...(risk.entry.role.deficit ? ["0–10′ "+name(risk.rival)+" → "+name(risk.entry)+" × "+risk.entry.role.deficit.kills+" · HD "+fmt(risk.entry.player.hd)+" vs "+fmt(risk.rival.player.hd)+" · KP "+Math.round(risk.entry.role.kp*100)+"%"] : []),
      ...(risk.entry.role.offlane ? offlaneFacts(risk.entry.role.offlane,name(risk.rival)) : []),
      ...(risk.history?risk.history.map(({own,opp},i)=>`${i?"10–20":"0–10"}′ 节奏分 ${own.score.toFixed(1)} 对 ${opp.score.toFixed(1)}`):
        [`全局 KDA ${kda(risk.entry.window)}，对手 ${kda(risk.rival.window)}`]),
      ...(risk.provisional?["助攻记录或位置识别存在不确定性"]:[])],risk.entry)
    :card("risk","主要责任",full.pressureNote==="责任接近"?"多人责任接近":"无明确责任人",
      a.closing && full.pressureNote!=="责任接近"?["终局事件可以解释比赛如何结束，但没有单名选手达到主要责任判定标准"]:["需满足职责失误条件、责任分至少 70，且领先下一候选人至少 8 分"]);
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
        "′ 英雄伤害 "+fmt(window.damage)+" · 建筑伤害 "+fmt(window.tower));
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
  return `<section class="match-analysis"><header><b>全局复盘</b><small>展开查看依据</small></header>
    ${card("result",a.known?(a.won?"获胜关键":"失利关键"):"胜负分析",title,facts,target)}
    ${contribution(a.me,true)}${blame}${contribution(a.impact,false)}${disruption || ""}${activityCards}${conductCards}</section>`;
}
