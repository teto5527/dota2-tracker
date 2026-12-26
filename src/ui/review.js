// Chart coordinates always use the selected player's perspective.
function reviewSeries(row,frames){
  const m=row.m, end=Number.isFinite(m.dur)?Math.min(Math.floor(m.dur/60),1440):0, sign=row.rad?1:-1;
  const values=Array.from({length:end+1},(_,i)=>Number.isFinite(m.ga?.[i])?m.ga[i]*sign:null);
  const events=[];
  const add=(minute,label,priority=1,second=minute*60)=>{
    if(minute>=0 && minute<=end) events.push({minute,label,priority,second});
  };
  const impact=frames[4]?.events;
  const side=o=>o.rad===row.rad?"己方":"敌方";
  if(impact?.opening) add(impact.opening.minute,side(impact.opening)+"建立经济优势",4);
  for(const o of impact?.recoveries||[]) add(Math.floor(o.first/60),side(o)+" · 逆风反打 · "+o.actors.map(x=>
    hname(m.players.find(p=>p.slot===x.slot)?.hero)).join(" / "),5,o.first);
  for(const o of impact?.losses||[]) add(o.end,side(o)+" · 优势流失 · "+o.actors.map(x=>
    hname(m.players.find(p=>p.slot===x.slot)?.hero)).join(" / "),4);
  const fight=impact?.fight;
  if(fight?.fallen.length){
    const t=fight.fallen[0].time;
    add(Math.floor(t/60),"关键团战 · "+fight.fallen.map(d=>hname(m.players.find(p=>p.slot===d.slot)?.hero)).join(" / ")+" 阵亡",6,t);
  }
  let high=0,low=0,prior=0;
  values.forEach((v,i)=>{
    if(v==null){ prior=0; return; }
    high=Math.max(high,v);
    low=Math.min(low,v);
    if(prior<0 && v>0) add(i,"己方反超",3);
    if(prior>0 && v<0) add(i,"敌方反超",3);
    if(v) prior=v;
  });
  if(high) add(values.indexOf(high),"最大优势",2);
  if(low) add(values.indexOf(low),"最大劣势",2);
  const boundaries=frames[2]?.minute===AFTER20?[0,10,20]:[0,10,20,35];
  const phases=frames.slice(0,4);
  for(let i=1;i<boundaries.length;i++){
    const a=phases[i-1].leader, b=phases[i].leader;
    if(a && b && a.player!==b.player) add(boundaries[i],"阶段领跑 · "+hname(b.player.hero),1,boundaries[i]*60+1);
  }
  for(const p of m.players){
    if(!p.hasKills || !p.k || p.kl?.length!==p.k) continue;
    const kills=p.kl.filter(([t])=>t>=0 && t<=m.dur).sort((a,b)=>a[0]-b[0]);
    for(let i=0;i<kills.length;i++){
      const [t,key]=kills[i], minute=Math.floor(t/60);
      const phase=boundaries.filter(b=>t>b*60).length-1;
      const last=phases[phase-1]?.leader?.player;
      if(last?.heroKey && p.rad!==last.rad && key==="npc_dota_hero_"+last.heroKey)
        add(minute,dur(Math.floor(t))+" "+hname(p.hero)+" 击杀上阶段领跑者 "+hname(last.hero),3,t);
      if(i>=2 && t-kills[i-2][0]<=15 && !(kills[i+1]?.[0]-kills[i-1][0]<=15))
        add(minute,dur(Math.floor(t))+" "+hname(p.hero)+" 15 秒内至少三杀",4,t);
    }
  }
  if(m.events){
    const mark=(time,label)=>add(Math.floor(time/60),dur(time)+" "+label,1,time);
    for(const event of m.events.buildings){
      const team=event.rad===row.rad?"己方":"敌方";
      if(event.kind==="fort") mark(event.time,team+"遗迹被摧毁");
      if(event.kind==="tower4") mark(event.time,team+"四塔被摧毁");
    }
    for(const rad of [true,false]){
      const rax=m.events.buildings.filter(b=>b.rad===rad && b.kind.includes("_rax_"));
      if(new Set(rax.map(b=>b.kind)).size===6)
        mark(rax.at(-1).time,(rad===row.rad?"己方":"敌方")+"三路兵营全部失守");
    }
    for(const event of m.events.absences){
      const p=m.players.find(x=>x.slot===event.slot);
      if(!p) continue;
      mark(event.start,hname(p.hero)+"断线");
      if(event.returned) mark(event.end,hname(p.hero)+"重连");
    }
    for(const event of m.events.buybacks){
      const p=m.players.find(x=>x.slot===event.slot);
      if(p && event.time>=m.dur-120) mark(event.time,hname(p.hero)+"买活");
    }
  }
  return {values,events:events.sort((a,b)=>a.second-b.second),high,low};
}

function qualityReview(row){
  const m=row.m, meta=m?.provenance;
  if(!meta) return "";
  const labels={k:"击杀",d:"死亡",a:"助攻",lh:"正补",dn:"反补",hd:"英雄伤害",td:"建筑伤害",
    gpm:"GPM",xpm:"XPM",level:"等级",nw:"净资产",heal:"治疗量",totalXp:"经验"};
  const source=key=>({opendota:"OpenDota",replay:"本地录像",stratz:"STRATZ"})[key] || "—";
  const coverage=key=>m.players.filter(p=>fieldQuality(m,p,key).status!=="missing").length;
  const gap=c=>Math.abs((m.players.find(p=>p.slot===c.slot)?.[c.field] ?? 0)-c.value);
  const conflicts=[...meta.conflicts].sort((a,b)=>gap(b)-gap(a)).map(c=>{
    const p=m.players.find(x=>x.slot===c.slot);
    if(!p || !Object.hasOwn(labels,c.field)) return "";
    const chosen=fieldQuality(m,p,c.field);
    return `<div>${esc(hname(p.hero))} · ${labels[c.field]}　${source(c.source)} ${fmt(c.value)}
      → 采用 ${source(chosen.source)} ${fmt(chosen.value)}</div>`;
  }).join("");
  const metrics=["hd","td","nw","gpm","xpm"].map(k=>labels[k]+" "+coverage(k)+"/"+m.players.length);
  return `<details class="combat-review quality-review" data-fold="quality-${esc(m.id)}">
    <summary>数据来源 · ${meta.sources.map(source).join(" + ")}${conflicts?" · 数值差异 "+meta.conflicts.length:""}</summary>
    <div>全局覆盖 · ${metrics.join(" · ")}</div>
    ${meta.sources.length>1?`<div>跨来源一致字段 · ${meta.verified.length}</div>`:""}
    ${conflicts?"<small>仅比较可核对的终局字段。计时和取整也会产生差异。</small>"+conflicts:""}
  </details>`;
}

function reviewHeader(row,full){
  const m=row.m;
  if(!m?.parsed) return "";
  const official=[m.radiantScore,m.direScore].every(x=>Number.isInteger(x)&&x>=0);
  const score=rad=>{
    if(official) return rad?m.radiantScore:m.direScore;
    const victims=m.players.filter(p=>p.rad!==rad);
    return victims.length===5 && victims.every(p=>Number.isInteger(p.d)&&p.d>=0)
      ? victims.reduce((n,p)=>n+p.d,0) : "—";
  };
  const result=m.winnerKnown===false || m.rw==null ? "胜负未知" : m.rw?"天辉胜":"夜魇胜";
  const scoreNote=official?"终场比分":[score(true),score(false)].includes("—")?"比分不完整":"按对方死亡数估算";
  const side=rad=>`<div class="review-side ${rad?"up":"down"}"><span>${rad?"天辉":"夜魇"}${rad===row.rad?" · 我":""}</span><b>${score(rad)}</b></div>`;
  const awards=[["节奏掌控者",full.leader],["战场主宰",full.dominator],["幕后功臣",full.helper],
    [full.pressure?.provisional?"疑似背锅位":"背锅位",full.pressure?.entry]];
  const scoreHtml=`<div class="review-score">${side(true)}<div><b>${result} · ${m.dur>0?dur(Math.round(m.dur)):"时长未知"}</b><small>${scoreNote}</small></div>${side(false)}</div>`;
  if(!awards.some(([,entry])=>entry)) return scoreHtml;
  return scoreHtml+`<div class="review-awards" aria-label="全局荣誉">${awards.filter(([,e])=>e).map(([title,e])=>
      `<button type="button" class="${e===full.pressure?.entry?"risk-award":""}" data-jump="${e.player.slot}">${himg(e.player.hero,"hs")}<span><small>${title}</small>${esc(hname(e.player.hero))}</span></button>`).join("")}</div>`;
}

function eventPeriod(second,merged){
  if(second<=600) return 10;
  if(second<=1200) return 20;
  return merged?AFTER20:second<=2100?35:LATE;
}
function timelineHtml(events,values,merged){
  if(!events.length) return "";
  const top=[];
  for(const e of [...events].sort((a,b)=>b.priority-a.priority)){
    if(top.every(t=>Math.abs(t.minute-e.minute)>=3)) top.push(e);
    if(top.length===3) break;
  }
  const button=e=>{
    const i=e.minute, before=Math.max(0,i-1), after=Math.min(values.length-1,i+1);
    const gap=after>before && values.slice(before,after+1).every(Number.isFinite)
      ? `<small>${before} 分钟 ${sign(values[before])} → ${after} 分钟 ${sign(values[after])}</small>`:"";
    return `<button type="button" data-minute="${i}" data-period="${eventPeriod(e.second,merged)}">
      <b class="n">${i} 分钟</b><span>${esc(e.label)}</span>${gap}</button>`;
  };
  return `<div class="review-timeline">${events.filter(e=>top.includes(e)).map(button).join("")}</div>`;
}

function reviewGraph(row,frames,time){
  if(!row.m?.parsed) return "";
  const {values,events,high,low}=reviewSeries(row,frames);
  const merged=frames[2]?.minute===AFTER20;
  const eventList=events.length?`<details data-fold="events-${esc(row.id)}"><summary>关键节点 · ${events.length}${values.some(Number.isFinite)?`　最大领先 ${fmt(high)} / 落后 ${fmt(Math.abs(low))}`:""}</summary>
    <div class="gold-events">${events.map(e=>`<button type="button" data-minute="${e.minute}" data-period="${eventPeriod(e.second,merged)}">${e.minute} 分钟 · ${esc(e.label)}</button>`).join("")}</div></details>`:"";
  if(values.filter(Number.isFinite).length<2){
    if(!events.length) return "";
    return `<section class="gold-review"><b>关键节点</b>${timelineHtml(events,values,merged)}${eventList}</section>`;
  }
  const gradient="gold-side-"+Number(row.id)+"-"+time;
  const end=values.length-1, scale=Math.max(1,high,-low);
  const x=i=>+(i/end*900).toFixed(2),y=v=>+(70-60*v/scale).toFixed(2);
  const range=tempoRange(row.m,time);
  const start=Math.min(end,range.start),stop=Math.min(end,Math.floor(range.end));
  const marked=new Set(events.map(e=>e.minute));
  let path="",areas="",segment=[];
  function finish(){
    if(!segment.length) return;
    const line="M"+segment.join(" L");
    path+=line;
    areas+=line+" V70 H"+segment[0].split(" ")[0]+" Z";
    segment=[];
  }
  values.forEach((v,i)=>{ if(v==null)finish();else segment.push(x(i)+" "+y(v)); });
  finish();
  const labels=values.map((v,i)=>i+" 分钟 · "+(v==null?"缺少数据":v===0?"经济持平":(v>0?"领先 ":"落后 ")+fmt(Math.abs(v))));
  const notes=values.map((_,i)=>events.filter(e=>e.minute===i).map(e=>e.label).join(" · "));
  const ticks=[0,10,20,35,end].filter((n,i)=>i===0||i===4||n<end*.92);
  return `<section class="gold-review">
    <div class="gold-head"><b>己方经济差</b><output>${labels[stop]}</output></div>
    <div class="gold-plot">
      <svg viewBox="0 0 900 140" preserveAspectRatio="none" aria-hidden="true">
        <defs><linearGradient id="${gradient}" x1="0" y1="0" x2="0" y2="140" gradientUnits="userSpaceOnUse">
          <stop offset=".5" stop-color="var(--jade)"/><stop offset=".5" stop-color="var(--ember-t)"/></linearGradient></defs>
        <rect x="${x(start)}" width="${x(stop)-x(start)}" height="140" fill="var(--info)" opacity=".055"/>
        <path d="M0 70H900" stroke="var(--ridge2)" stroke-dasharray="4 4"/>
        <path d="${areas}" fill="url(#${gradient})" opacity=".18"/>
        <path d="${path}" fill="none" stroke="url(#${gradient})" stroke-width="2" vector-effect="non-scaling-stroke"/>
      </svg>
      ${values.map((v,i)=>v!=null && (marked.has(i)||values[i-1]==null&&values[i+1]==null)?`<i style="left:${100*i/end}%;top:${y(v)/1.4}%"></i>`:"").join("")}
      <input type="range" data-cursor="${gradient}" min="0" max="${end}" value="${stop}" aria-label="查看每分钟经济差" aria-valuetext="${labels[stop]}" data-readings="${esc(JSON.stringify(labels))}" data-notes="${esc(JSON.stringify(notes))}">
    </div>
    <div class="gold-ticks">${ticks.map(i=>`<span style="left:${100*i/end}%">${i} 分钟</span>`).join("")}</div>
    <div class="gold-note">${esc(notes[stop])}</div>
    ${timelineHtml(events,values,merged)}
    ${eventList}
    </section>`;
}

function mirrorStats(a,b,terminal,source,full=terminal,best){
  if(!a||!b) return "";
  // STRATZ phase rates use net worth. Only the match average is actual GPM.
  const goldRate=source==="stratz" && !full
    ? ["GPM（全局）",a.player.gpm,b.player.gpm]
    : ["GPM",a.window.gpm,b.window.gpm,best?.gpm];
  const rows=[["击杀",a.window.k,b.window.k],["死亡",a.window.d,b.window.d],["助攻",a.window.a,b.window.a],
    goldRate,["XPM",a.window.xpm,b.window.xpm,best?.xpm],[terminal?"净资产":"累计经济",a.gold,b.gold]];
  const through=a.window.healingThrough ?? b.window.healingThrough;
  const healing=through==null ? "治疗量" : "治疗量 · ≤"+through+" 分钟";
  for(const [label,key] of [["净资产变化","netWorthDelta"],["英雄伤害","heroDamage"],
    ["建筑伤害","towerDamage"],[healing,"healing"],["死亡经济损失","goldLost"]]){
    rows.push([label,a.window[key],b.window[key]]);
  }
  if(full && (a.role?.siege || b.role?.siege)){
    const stat=(entry,key)=>entry.player.td===0?0:entry.role?.siege?.[key];
    for(const [label,key] of [["敌方五人存活","five"],["敌方四人存活","four"],["敌方至少两人阵亡","depleted"],["存活人数未确认","unknown"],["加权建筑伤害","credit"]])
      rows.push([label,stat(a,key),stat(b,key)]);
  }
  return `<div class="mirror"><header><b>${esc(hname(a.player.hero))}</b><small>阶段对比</small><b>${esc(hname(b.player.hero))}</b></header>${rows.filter(([,l,r])=>Number.isFinite(l)||Number.isFinite(r)).map(([label,l,r,peak])=>{
    const max=Math.max(1,Math.abs(l??0),Math.abs(r??0));
    const cell=v=>Number.isFinite(v)?`<span class="${v===peak?"pace-first":""}" style="--extent:${Math.abs(v)/max*100}%">${fmt(Math.round(v))}</span>`:"<span>—</span>";
    return `<div>${cell(l)}<small>${label}</small>${cell(r)}</div>`;
  }).join("")}</div>`;
}

function responsibilityBars(role,scale){
  if(!role?.components) return "";
  const [kind,a,b]=role.exposureEvidence??[];
  const metric=(label,value)=>"<span>"+label+"</span> "+value;
  const number=n=>Number.isFinite(n)?Number(n.toFixed(1)):"—";
  const evidence={
    untraded:["死亡",metric("阵亡前后12秒内己方无击杀",a)],
    deaths:["死亡",metric("每十分钟死亡",number(a))],
    lane:["核心对线劣势",metric("同路核心对线指数",number(a))+" / 100 · <span>低于 50 开始计分</span>"],
    fights:["团战阵亡",metric("相关团战争亡",a)+" · "+metric("被同位置对手击杀",b)],
    repeated:["多阶段阵亡",metric("落后阶段死亡合计",a)],
    early:["前中期节奏差",metric("前两阶段平均节奏落后",number(a))],
    direct:["中路对位阵亡",metric("前十分钟被敌方中单击杀",a)],
    share:["队内死亡占比",metric("占全队死亡",number(a*100)+"%")],
    participation:["参战不足",metric("全局参战率",number(a*100)+"%")]
  }[kind];
  const note=evidence && role.components[3]>=.05?
    '<small class="exposure-note">'+evidence[1]+' · <span>此项上限 20 分</span></small>':"";
  const labels=["职责缺口","对位差距","持续受压",evidence?.[0]??"失分依据","中路失控","贡献减免","参与与资源","关键事件"];
  labels.push("阶段责任补差");
  return `<div class="risk-bars"><b>责任分 ${role.responsibility}</b>${role.components.map((n,i)=>Math.abs(n)>=.05?
    `<div><span>${labels[i]}</span><i class="${n>0?"cost":"credit"}" style="--points:${50*Math.abs(n)/scale}%"></i><span>${n>0?"+":""}${n.toFixed(1)}</span></div>${i===3?note:""}`:"").join("")}<small>合计限制在 0–100 分，四舍五入。</small></div>`;
}
function bindReview(root,showFull,showPeriod){
  function selectMinute(input,i){
    const graph=input.closest(".gold-review");
    const label=JSON.parse(input.dataset.readings)[i], note=JSON.parse(input.dataset.notes)[i];
    for(const button of graph.querySelectorAll("[data-minute]")){
      button.classList.toggle("selected-minute",Number(button.dataset.minute)===i);
    }
    input.value=i;
    input.dataset.inspected="true";
    input.setAttribute("aria-valuetext",label+" "+note);
    graph.querySelector("output").textContent=label;
    graph.querySelector(".gold-note").textContent=note;
  }
  root.addEventListener("input",e=>{
    if(e.target.matches("[data-readings]")) selectMinute(e.target,+e.target.value);
  });
  root.addEventListener("pointermove",e=>{
    if(e.pointerType!=="mouse" || e.buttons || !e.target.matches("[data-readings]")) return;
    const input=e.target, box=input.getBoundingClientRect();
    const i=Math.max(0,Math.min(+input.max,Math.round((e.clientX-box.left)/box.width*input.max)));
    if(+input.value!==i) selectMinute(input,i);
  });
  root.addEventListener("click",e=>{
    const jump=e.target.closest("[data-jump]"), event=e.target.closest("[data-minute]");
    if(event){
      const minute=Number(event.dataset.minute);
      const board=showPeriod?.(event,Number(event.dataset.period)) || event.closest(".tempo-board");
      const input=board.querySelector(".gold-review [data-readings]");
      const target=input || board.querySelector(".tempo-cards [aria-pressed=true]");
      if(input) selectMinute(input,minute);
      target?.focus({preventScroll:true});
      target?.scrollIntoView({block:"center"});
    }
    if(jump){
      const board=showFull ? showFull(jump) : jump.closest(".tempo-board");
      const player=board.querySelector('[data-player="'+jump.dataset.jump+'"]');
      if(!player) return;
      player.closest(".tempo-duel").querySelector("details").open=true;
      player.focus({preventScroll:true});
      player.scrollIntoView({block:"center"});
    }
  });
}
